// Minimal obs-websocket v5 client: Hello/Identify handshake (with password
// auth), requests matched to responses by id, events handed to a callback.
// JSON in, JSON out — payloads are forwarded to the hub untouched.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result, bail};
use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use futures_util::{SinkExt, StreamExt};
use rawtoh_module_sdk::RpcError;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tokio::sync::{mpsc, oneshot, watch};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

// obs-websocket opcodes.
const OP_HELLO: u64 = 0;
const OP_IDENTIFY: u64 = 1;
const OP_IDENTIFIED: u64 = 2;
const OP_EVENT: u64 = 5;
const OP_REQUEST: u64 = 6;
const OP_RESPONSE: u64 = 7;

/// EventSubscription::All (every non-high-volume category). The hub's own
/// subscription table decides what actually gets forwarded.
const EVENT_SUBSCRIPTIONS: u64 = 0x7FF;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);

pub type EventCallback = Arc<dyn Fn(&str, Value) + Send + Sync>;

struct Shared {
    tx: mpsc::UnboundedSender<Message>,
    pending: Mutex<HashMap<String, oneshot::Sender<Result<Value, RpcError>>>>,
    next_id: AtomicU64,
    closed: watch::Sender<bool>,
}

impl Shared {
    fn mark_closed(&self) {
        self.closed.send_replace(true);
        for (_, tx) in std::mem::take(&mut *self.pending.lock().unwrap()) {
            let _ = tx.send(Err(RpcError::internal("OBS connection closed")));
        }
    }

    fn incoming(&self, msg: Value, on_event: &EventCallback) {
        let d = &msg["d"];
        match msg["op"].as_u64() {
            Some(OP_EVENT) => {
                if let Some(event) = d["eventType"].as_str() {
                    on_event(event, d.get("eventData").cloned().unwrap_or(json!({})));
                }
            }
            Some(OP_RESPONSE) => {
                let Some(id) = d["requestId"].as_str() else {
                    return;
                };
                let Some(tx) = self.pending.lock().unwrap().remove(id) else {
                    return;
                };
                let status = &d["requestStatus"];
                let outcome = if status["result"] == true {
                    Ok(d.get("responseData").cloned().unwrap_or(json!({})))
                } else {
                    // obs-websocket RequestStatus codes (e.g. 600 ResourceNotFound) pass through.
                    Err(RpcError::new(
                        status["code"].as_i64().unwrap_or(-32603),
                        status["comment"].as_str().unwrap_or("OBS request failed"),
                    ))
                };
                let _ = tx.send(outcome);
            }
            _ => {}
        }
    }
}

#[derive(Clone)]
pub struct ObsClient {
    shared: Arc<Shared>,
}

impl ObsClient {
    pub async fn connect(
        url: &str,
        password: Option<&str>,
        on_event: EventCallback,
    ) -> Result<Self> {
        let (ws, _) = connect_async(url).await?;
        let (mut sink, mut stream) = ws.split();

        let hello = next_json(&mut stream).await.context("waiting for Hello")?;
        if hello["op"] != OP_HELLO {
            bail!("expected Hello, got {hello}");
        }
        let mut identify = json!({ "rpcVersion": 1, "eventSubscriptions": EVENT_SUBSCRIPTIONS });
        if let Some(auth) = hello["d"].get("authentication") {
            let Some(password) = password else {
                bail!("OBS requires a password (--obs-password)");
            };
            let (challenge, salt) = (str_of(&auth["challenge"]), str_of(&auth["salt"]));
            identify["authentication"] = json!(auth_string(password, &salt, &challenge));
        }
        sink.send(Message::text(
            json!({ "op": OP_IDENTIFY, "d": identify }).to_string(),
        ))
        .await?;
        let identified = next_json(&mut stream)
            .await
            .context("waiting for Identified")?;
        if identified["op"] != OP_IDENTIFIED {
            bail!("identify rejected: {identified}");
        }
        log::info!(
            "OBS connected: obs-websocket {} (rpc {})",
            hello["d"]["obsWebSocketVersion"].as_str().unwrap_or("?"),
            identified["d"]["negotiatedRpcVersion"]
        );

        let (tx, mut rx) = mpsc::unbounded_channel::<Message>();
        let (closed, _) = watch::channel(false);
        let shared = Arc::new(Shared {
            tx,
            pending: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
            closed,
        });

        let writer_shared = shared.clone();
        tokio::spawn(async move {
            let mut closed_rx = writer_shared.closed.subscribe();
            loop {
                tokio::select! {
                    msg = rx.recv() => match msg {
                        Some(msg) => if sink.send(msg).await.is_err() { break },
                        None => break,
                    },
                    _ = wait_closed(&mut closed_rx) => break,
                }
            }
            let _ = sink.close().await;
        });

        let reader_shared = shared.clone();
        tokio::spawn(async move {
            while let Some(Ok(msg)) = stream.next().await {
                match msg {
                    Message::Text(text) => {
                        if let Ok(v) = serde_json::from_str::<Value>(&text) {
                            reader_shared.incoming(v, &on_event);
                        }
                    }
                    Message::Close(frame) => {
                        log::warn!("OBS closed the connection: {frame:?}");
                        break;
                    }
                    _ => {}
                }
            }
            reader_shared.mark_closed();
        });

        Ok(Self { shared })
    }

    pub async fn request(
        &self,
        request_type: &str,
        data: Option<Value>,
    ) -> Result<Value, RpcError> {
        if *self.shared.closed.borrow() {
            return Err(RpcError::internal("OBS connection closed"));
        }
        let id = self
            .shared
            .next_id
            .fetch_add(1, Ordering::Relaxed)
            .to_string();
        let (tx, rx) = oneshot::channel();
        self.shared.pending.lock().unwrap().insert(id.clone(), tx);
        let mut d = json!({ "requestType": request_type, "requestId": id });
        if let Some(data) = data {
            d["requestData"] = data;
        }
        let msg = json!({ "op": OP_REQUEST, "d": d }).to_string();
        // A dead socket surfaces through the reader task; nothing to do here.
        let _ = self.shared.tx.send(Message::text(msg));
        match tokio::time::timeout(REQUEST_TIMEOUT, rx).await {
            Ok(Ok(res)) => res,
            Ok(Err(_)) => Err(RpcError::internal("OBS connection closed")),
            Err(_) => {
                self.shared.pending.lock().unwrap().remove(&id);
                Err(RpcError::internal("OBS request timed out"))
            }
        }
    }

    pub async fn wait_closed(&self) {
        wait_closed(&mut self.shared.closed.subscribe()).await;
    }
}

/// Discards the `watch::Ref` so callers' futures stay `Send`.
async fn wait_closed(rx: &mut watch::Receiver<bool>) {
    let _ = rx.wait_for(|c| *c).await;
}

async fn next_json<S>(stream: &mut S) -> Result<Value>
where
    S: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
{
    loop {
        match stream.next().await {
            Some(Ok(Message::Text(text))) => return Ok(serde_json::from_str(&text)?),
            Some(Ok(Message::Close(frame))) => bail!("OBS closed the connection: {frame:?}"),
            Some(Ok(_)) => continue,
            Some(Err(err)) => return Err(err.into()),
            None => bail!("OBS closed the connection"),
        }
    }
}

fn str_of(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_owned()
}

/// obs-websocket auth: base64(sha256(base64(sha256(password + salt)) + challenge)).
fn auth_string(password: &str, salt: &str, challenge: &str) -> String {
    let secret = B64.encode(Sha256::digest(format!("{password}{salt}")));
    B64.encode(Sha256::digest(format!("{secret}{challenge}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    // Salt/challenge from the obs-websocket protocol docs; expected value
    // computed with an independent (Python hashlib) implementation.
    #[test]
    fn auth_string_matches_reference() {
        assert_eq!(
            auth_string(
                "supersecretpassword",
                "PZVbYpvAnZut2SS6JNJytDm9",
                "ztTBnnuqrqaKDzRM3xcVdbYm"
            ),
            "zZgWipvwSGrw748kHN4gNpBC1IaeiiWX3Hjkrm849Sc="
        );
    }
}

#[cfg(test)]
mod server_tests {
    use super::*;
    use tokio::net::TcpListener;
    use tokio_tungstenite::accept_async;

    /// A scripted obs-websocket server: Hello (with auth) → check Identify →
    /// Identified → answer one GetVersion → push one event.
    #[tokio::test]
    async fn handshake_request_and_event() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let url = format!("ws://{}", listener.local_addr().unwrap());
        let expected_auth = auth_string("pw", "salt", "chal");

        tokio::spawn(async move {
            let (tcp, _) = listener.accept().await.unwrap();
            let mut ws = accept_async(tcp).await.unwrap();
            let hello = json!({ "op": 0, "d": { "obsWebSocketVersion": "5.5.0", "rpcVersion": 1,
                "authentication": { "challenge": "chal", "salt": "salt" } } });
            ws.send(Message::text(hello.to_string())).await.unwrap();

            let identify: Value = match ws.next().await.unwrap().unwrap() {
                Message::Text(t) => serde_json::from_str(&t).unwrap(),
                other => panic!("{other:?}"),
            };
            assert_eq!(identify["op"], 1);
            assert_eq!(identify["d"]["authentication"], expected_auth);
            ws.send(Message::text(
                json!({ "op": 2, "d": { "negotiatedRpcVersion": 1 } }).to_string(),
            ))
            .await
            .unwrap();

            let request: Value = match ws.next().await.unwrap().unwrap() {
                Message::Text(t) => serde_json::from_str(&t).unwrap(),
                other => panic!("{other:?}"),
            };
            assert_eq!(request["d"]["requestType"], "GetSceneList");
            let response = json!({ "op": 7, "d": { "requestType": "GetSceneList",
                "requestId": request["d"]["requestId"], "requestStatus": { "result": true, "code": 100 },
                "responseData": { "scenes": [] } } });
            ws.send(Message::text(response.to_string())).await.unwrap();

            let event = json!({ "op": 5, "d": { "eventType": "StreamStateChanged", "eventIntent": 64,
                "eventData": { "outputActive": true, "outputState": "OBS_WEBSOCKET_OUTPUT_STARTED" } } });
            ws.send(Message::text(event.to_string())).await.unwrap();
            // Keep the socket open until the test drops the client.
            while ws.next().await.is_some() {}
        });

        let (ev_tx, mut ev_rx) = mpsc::unbounded_channel::<(String, Value)>();
        let on_event: EventCallback = Arc::new(move |name, data| {
            let _ = ev_tx.send((name.to_owned(), data));
        });
        let client = ObsClient::connect(&url, Some("pw"), on_event)
            .await
            .unwrap();

        let scenes = client.request("GetSceneList", None).await.unwrap();
        assert_eq!(scenes, json!({ "scenes": [] }));

        let (name, data) = ev_rx.recv().await.unwrap();
        assert_eq!(name, "StreamStateChanged");
        assert_eq!(data["outputActive"], true);
    }
}
