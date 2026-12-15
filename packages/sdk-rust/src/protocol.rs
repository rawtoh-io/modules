//! Every method the hub itself knows, both directions (rawtoh-io/app:
//! `apps/rpc/src/protocol.rs`). A module's own methods (`chat.say`, ...) are
//! not here: they reach [`crate::Handler::call`] as plain strings.

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

/// A call a module makes on the hub: its params, and the answer it gets.
pub trait HubRequest: Serialize {
    const METHOD: &'static str;
    type Response: DeserializeOwned;
}

#[derive(Serialize)]
pub struct Ping {}

impl HubRequest for Ping {
    const METHOD: &'static str = "ping";
    /// `"pong"`.
    type Response = String;
}

#[derive(Serialize)]
pub struct SessionChallenge<'a> {
    pub instance_id: &'a str,
}

#[derive(Debug, Deserialize)]
pub struct Challenge {
    pub nonce: String,
    /// Seconds. Informative: the SDK signs right away.
    #[serde(default)]
    pub expires_in: Option<u64>,
}

impl HubRequest for SessionChallenge<'_> {
    const METHOD: &'static str = "session.challenge";
    type Response = Challenge;
}

#[derive(Serialize)]
pub struct SessionRegister<'a> {
    pub instance_id: &'a str,
    pub signature: &'a str,
}

impl HubRequest for SessionRegister<'_> {
    const METHOD: &'static str = "session.register";
    /// Always `true`: a refusal is an RPC error.
    type Response = bool;
}

/// Notification: one event for one subscription.
#[derive(Serialize)]
pub struct EventSubscription<'a> {
    pub subscription: &'a str,
    pub result: &'a serde_json::Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub emitted_by: Option<&'a str>,
}

impl EventSubscription<'_> {
    pub const METHOD: &'static str = "event.subscription";
}

/// Calls the hub makes on a module, all handled by the SDK. Params are
/// positional; `event.subscribe` answers a subscription id or `null`.
pub mod module_method {
    pub const PING: &str = "ping";
    pub const EVENT_SUBSCRIBE: &str = "event.subscribe";
    pub const EVENT_UNSUBSCRIBE: &str = "event.unsubscribe";
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    // The shapes apps/rpc/src/protocol.rs parses.
    #[test]
    fn serializes_what_the_hub_parses() {
        assert_eq!(serde_json::to_value(Ping {}).unwrap(), json!({}));
        assert_eq!(
            serde_json::to_value(SessionRegister {
                instance_id: "i",
                signature: "s"
            })
            .unwrap(),
            json!({ "instance_id": "i", "signature": "s" })
        );
        let result = json!({ "a": 1 });
        let event = EventSubscription {
            subscription: "s1",
            result: &result,
            emitted_by: None,
        };
        assert_eq!(
            serde_json::to_value(&event).unwrap(),
            json!({ "subscription": "s1", "result": { "a": 1 } })
        );
        let challenge: Challenge =
            serde_json::from_value(json!({ "nonce": "n", "expires_in": 60 })).unwrap();
        assert_eq!(challenge.nonce, "n");
        assert!(serde_json::from_value::<Challenge>(Value::Null).is_err());
    }
}
