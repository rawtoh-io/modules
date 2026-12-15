// Load generator for the hub. Enrolls like any module, accepts subscriptions
// to the events in EVENTS, then every second emits a random burst
// (--min..=--max) of fake payloads on each subscribed event. Shapes mirror
// module-twitch / module-obs so existing triggers can be pointed at it.
// No upstream service, no state beyond identity.json.

use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result};
use clap::Parser;
use rawtoh_module_sdk::{
    Handler, HubConnection, HubOptions, Identity, MethodFuture, RpcError, enroll,
};
use serde_json::{Value, json};

const IDENTITY_FILE: &str = "identity.json";

#[derive(Parser)]
#[command(
    version,
    about = "Rawtoh fake module: spams subscribed events to load-test the hub"
)]
struct Cli {
    #[arg(long, env = "RAWTOH_API_URL", default_value = "https://app.rawtoh.io")]
    rawtoh_api: String,
    #[arg(long, env = "RAWTOH_WS_URL", default_value = "wss://rpc.rawtoh.io")]
    rawtoh_ws: String,
    /// One-shot enrollment token from Module → Instances. Re-enrolls when given.
    #[arg(long, env = "RAWTOH_ENROLL_TOKEN")]
    enroll: Option<String>,
    /// Where identity.json lives (mode 600).
    #[arg(long, env = "STATE_DIR", default_value = "./state")]
    state_dir: PathBuf,

    /// Events per second per subscribed event, lower bound.
    #[arg(long, env = "MIN", default_value_t = 1)]
    min: u32,
    /// Events per second per subscribed event, upper bound.
    #[arg(long, env = "MAX", default_value_t = 200)]
    max: u32,
}

// ── Fake events ──────────────────────────────────────────────────────
// One row per event the module can emit: name (as in manifest.json
// `x-events`) and a payload generator. Adding an event = a row here + an
// entry in manifest.json; the test below keeps the two in sync.

type Generator = fn() -> Value;

const EVENTS: &[(&str, Generator)] = &[
    ("chat.message", chat_message),
    ("chat.sub", chat_sub),
    ("chat.raid", chat_raid),
    ("eventsub.channel_follow", channel_follow),
    ("scene.current_changed", scene_current_changed),
    ("stream.state_changed", stream_state_changed),
    ("input.mute_state_changed", input_mute_state_changed),
];

fn generator(event: &str) -> Option<Generator> {
    EVENTS.iter().find(|(n, _)| *n == event).map(|(_, g)| *g)
}

const ADJECTIVES: &[&str] = &[
    "sneaky", "loud", "tiny", "epic", "sleepy", "spicy", "chill", "hyper",
];
const NOUNS: &[&str] = &[
    "panda", "viking", "toaster", "gamer", "otter", "wizard", "noodle", "pixel",
];
const PHRASES: &[&str] = &[
    "PogChamp",
    "gg",
    "LUL",
    "first!!",
    "what a play",
    "F",
    "hello chat",
    "this is fine",
    "clip it",
    "nice",
    "Kappa",
    "POGGERS",
    "hi everyone",
    "when stream ends?",
    "lol",
    "W",
];
const SCENES: &[&str] = &["Starting", "Game", "Just Chatting", "BRB", "Ending"];
const INPUTS: &[&str] = &["Mic", "Desktop Audio", "Webcam", "Game Capture"];

fn pick(list: &'static [&'static str]) -> &'static str {
    list[fastrand::usize(..list.len())]
}

fn username() -> String {
    format!(
        "{}_{}{}",
        pick(ADJECTIVES),
        pick(NOUNS),
        fastrand::u16(1..999)
    )
}

fn sentence() -> String {
    (0..fastrand::usize(1..=4))
        .map(|_| pick(PHRASES))
        .collect::<Vec<_>>()
        .join(" ")
}

fn hex_id() -> String {
    format!("{:016x}{:016x}", fastrand::u64(..), fastrand::u64(..))
}

fn uuid() -> String {
    let h = hex_id();
    format!(
        "{}-{}-{}-{}-{}",
        &h[..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..32]
    )
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn chat_message() -> Value {
    let user = username();
    json!({
        "id": hex_id(),
        "channel": "fake_channel",
        "channel_id": "0",
        "user_id": fastrand::u32(1000..999_999).to_string(),
        "username": user,
        "display_name": user,
        "message": sentence(),
        "timestamp": now_ms(),
        "color": null,
        "is_cheer": false,
        "bits": 0,
        "is_first": fastrand::u8(..20) == 0,
        "is_returning_chatter": false,
        "is_reply": false,
        "parent_message_id": null,
        "parent_message_text": null,
        "is_broadcaster": false,
        "is_mod": fastrand::u8(..10) == 0,
        "is_subscriber": fastrand::bool(),
        "is_vip": false,
    })
}

fn chat_sub() -> Value {
    let user = username();
    let plan = pick(&["1000", "2000", "3000", "Prime"]);
    json!({
        "channel": "fake_channel",
        "user_id": fastrand::u32(1000..999_999).to_string(),
        "username": user,
        "display_name": user,
        "plan": plan,
        "plan_name": format!("Tier {plan}"),
        "is_prime": plan == "Prime",
        "months": fastrand::u8(1..=36),
        "streak": fastrand::u8(0..=12),
        "message": sentence(),
    })
}

fn chat_raid() -> Value {
    let user = username();
    json!({
        "channel": "fake_channel",
        "username": user,
        "display_name": user,
        "viewer_count": fastrand::u32(1..5000),
    })
}

fn channel_follow() -> Value {
    let user = username();
    json!({
        "user_id": fastrand::u32(1000..999_999).to_string(),
        "user_name": user,
        "user_display_name": user,
        "broadcaster_id": "0",
        "followed_at": now_ms(),
    })
}

fn scene_current_changed() -> Value {
    json!({ "sceneName": pick(SCENES), "sceneUuid": uuid() })
}

fn stream_state_changed() -> Value {
    let active = fastrand::bool();
    json!({
        "outputActive": active,
        "outputState": if active { "OBS_WEBSOCKET_OUTPUT_STARTED" } else { "OBS_WEBSOCKET_OUTPUT_STOPPED" },
    })
}

fn input_mute_state_changed() -> Value {
    json!({ "inputName": pick(INPUTS), "inputUuid": uuid(), "inputMuted": fastrand::bool() })
}

// ── Hub side ─────────────────────────────────────────────────────────

/// Accepts subscriptions to known events; the spam loop reads `wanted`.
struct Fake {
    wanted: Arc<Mutex<HashSet<String>>>,
}

impl Handler for Fake {
    fn call(&self, method: &str, params: Value) -> MethodFuture {
        let res = match method {
            // Lets a trigger round-trip a call: returns what it got.
            "fake.echo" => Ok(params),
            _ => Err(RpcError::method_not_found(method)),
        };
        Box::pin(async move { res })
    }

    fn subscribe(&self, event: &str) -> MethodFuture<bool> {
        let known = generator(event).is_some();
        if known {
            self.wanted.lock().unwrap().insert(event.to_owned());
            log::info!("hub wants {event}");
        } else {
            log::warn!("hub asked for unknown event {event}");
        }
        Box::pin(async move { known })
    }

    fn unsubscribe(&self, event: &str) -> MethodFuture<()> {
        self.wanted.lock().unwrap().remove(event);
        Box::pin(async {})
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    let cli = Cli::parse();
    anyhow::ensure!(
        cli.min >= 1 && cli.min <= cli.max,
        "need 1 <= --min <= --max"
    );
    std::fs::create_dir_all(&cli.state_dir)?;
    let identity_path = cli.state_dir.join(IDENTITY_FILE);

    let identity: Identity = match cli.enroll {
        Some(token) => {
            let enrolled = enroll(&cli.rawtoh_api, &token).await?;
            write_private(
                &identity_path,
                &serde_json::to_vec_pretty(&enrolled.identity)?,
            )?;
            log::info!(
                "enrolled as {} ({})",
                enrolled.instance_name,
                enrolled.identity.instance_id
            );
            enrolled.identity
        }
        None => serde_json::from_slice(
            &std::fs::read(&identity_path)
                .context("not enrolled: pass --enroll <token> (Module → Instances → Re-enroll)")?,
        )?,
    };

    let wanted = Arc::new(Mutex::new(HashSet::new()));
    let hub = HubConnection::new(
        HubOptions {
            url: cli.rawtoh_ws,
            identity,
            label: Some("fake".into()),
        },
        Fake {
            wanted: wanted.clone(),
        },
    );
    hub.start().await.context("hub registration")?;

    let spammer = {
        let hub = hub.clone();
        let (min, max) = (cli.min, cli.max);
        async move {
            let mut tick = tokio::time::interval(Duration::from_secs(1));
            let mut total: u64 = 0;
            loop {
                tick.tick().await;
                if !hub.connected() {
                    continue;
                }
                let events: Vec<String> = wanted.lock().unwrap().iter().cloned().collect();
                if events.is_empty() {
                    continue;
                }
                let n = fastrand::u32(min..=max);
                for event in &events {
                    let Some(generate) = generator(event) else {
                        continue;
                    };
                    for _ in 0..n {
                        hub.emit(event, generate(), None);
                    }
                }
                total += u64::from(n) * events.len() as u64;
                log::info!("sent {n} × {} event(s), total {total}", events.len());
            }
        }
    };

    let mut status = hub.status();
    tokio::select! {
        _ = spammer => Ok(()),
        _ = async {
            loop {
                if status.changed().await.is_err() { break }
                let reason = status.borrow().reason;
                if let Some(reason) = reason {
                    log::error!("hub refused reconnection: {reason:?}");
                    break;
                }
            }
        } => anyhow::bail!("hub refused reconnection"),
        _ = tokio::signal::ctrl_c() => {
            hub.stop();
            Ok(())
        }
    }
}

#[cfg(unix)]
fn write_private(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(path)?
        .write_all(bytes)
}

#[cfg(not(unix))]
fn write_private(path: &std::path::Path, bytes: &[u8]) -> std::io::Result<()> {
    std::fs::write(path, bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// manifest.json `x-events` and EVENTS must list the same names, and every
    /// generator must produce exactly the properties the manifest declares.
    #[test]
    fn manifest_and_generators_agree() {
        let manifest: Value = serde_json::from_str(include_str!("../manifest.json")).unwrap();
        let declared = manifest["x-events"].as_array().unwrap();
        assert_eq!(declared.len(), EVENTS.len());
        for event in declared {
            let name = event["name"].as_str().unwrap();
            let generate = generator(name).unwrap_or_else(|| panic!("no generator for {name}"));
            let payload = generate();
            let mut got: Vec<&str> = payload
                .as_object()
                .unwrap()
                .keys()
                .map(String::as_str)
                .collect();
            let mut want: Vec<&str> = event["payload"]["properties"]
                .as_object()
                .unwrap()
                .keys()
                .map(String::as_str)
                .collect();
            got.sort();
            want.sort();
            assert_eq!(got, want, "payload keys for {name}");
        }
    }
}
