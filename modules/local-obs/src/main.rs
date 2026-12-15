// Standalone bridge between a local obs-websocket (OBS Studio) and a Rawtoh
// hub. Enrolls like any module, then proxies hub methods to obs-websocket
// requests and obs-websocket events to hub events. Same method/event names
// and payloads as module-obs (tables copied from its rpc.ts / obs.ts), so
// the same manifest.json and the same triggers work.

mod obs;

use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use anyhow::{Context, Result};
use clap::Parser;
use rawtoh_module_sdk::{
    Handler, HubConnection, HubOptions, Identity, MethodFuture, RpcError, enroll,
};
use serde_json::{Map, Value, json};

use crate::obs::ObsClient;

const IDENTITY_FILE: &str = "identity.json";

#[derive(Parser)]
#[command(version, about = "Rawtoh OBS bridge: obs-websocket ↔ hub")]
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

    /// obs-websocket server (OBS → Tools → WebSocket Server Settings).
    #[arg(long, env = "OBS_URL", default_value = "ws://127.0.0.1:4455")]
    obs_url: String,
    #[arg(long, env = "OBS_PASSWORD")]
    obs_password: Option<String>,
}

// ── Tables (mirror of module-obs rpc.ts / shared/obs.ts) ─────────────

/// Rawtoh event name → obs-websocket event type. Payloads pass through unchanged.
#[rustfmt::skip]
const EVENTS: &[(&str, &str)] = &[
    ("scene.current_changed", "CurrentProgramSceneChanged"),
    ("scene.preview_changed", "CurrentPreviewSceneChanged"),
    ("scene.list_changed", "SceneListChanged"),
    ("scene.created", "SceneCreated"),
    ("scene.removed", "SceneRemoved"),
    ("scene.name_changed", "SceneNameChanged"),
    ("scene_item.enable_state_changed", "SceneItemEnableStateChanged"),
    ("input.mute_state_changed", "InputMuteStateChanged"),
    ("input.volume_changed", "InputVolumeChanged"),
    ("input.created", "InputCreated"),
    ("input.removed", "InputRemoved"),
    ("input.name_changed", "InputNameChanged"),
    ("stream.state_changed", "StreamStateChanged"),
    ("record.state_changed", "RecordStateChanged"),
    ("replay_buffer.state_changed", "ReplayBufferStateChanged"),
    ("transition.current_changed", "CurrentSceneTransitionChanged"),
    ("transition.started", "SceneTransitionStarted"),
    ("transition.ended", "SceneTransitionEnded"),
    ("filter.enable_state_changed", "SourceFilterEnableStateChanged"),
    ("studio_mode.state_changed", "StudioModeStateChanged"),
    ("virtual_cam.state_changed", "VirtualcamStateChanged"),
    ("exit.started", "ExitStarted"),
];

fn rawtoh_event(obs_event: &str) -> Option<&'static str> {
    EVENTS
        .iter()
        .find(|(_, o)| *o == obs_event)
        .map(|(r, _)| *r)
}

#[derive(Clone, Copy)]
enum Arg {
    Str(&'static str),
    Num(&'static str),
    Bool(&'static str),
    Obj(&'static str),
}

impl Arg {
    fn name(self) -> &'static str {
        match self {
            Arg::Str(n) | Arg::Num(n) | Arg::Bool(n) | Arg::Obj(n) => n,
        }
    }

    /// The param under its own name, when present and of the right type
    /// (an empty string counts as absent, like module-obs).
    fn pick(self, params: &Value) -> Option<Value> {
        let v = params.get(self.name())?;
        match self {
            Arg::Str(_) => v.as_str().filter(|s| !s.is_empty()).map(Value::from),
            Arg::Num(_) => v.as_f64().filter(|n| n.is_finite()).map(|_| v.clone()),
            Arg::Bool(_) => v.as_bool().map(Value::from),
            Arg::Obj(_) => v.is_object().then(|| v.clone()),
        }
    }
}

/// One hub method → one obs-websocket request. `extra` are fixed fields,
/// `req` must be present, `opt` are copied when present.
struct M {
    name: &'static str,
    request: &'static str,
    req: &'static [Arg],
    opt: &'static [Arg],
    extra: &'static [(&'static str, &'static str)],
}

#[rustfmt::skip]
const NONE: M = M { name: "", request: "", req: &[], opt: &[], extra: &[] };
#[rustfmt::skip]
const MEDIA: M = M { request: "TriggerMediaInputAction", req: &[Arg::Str("inputName")], ..NONE };

#[rustfmt::skip]
const METHODS: &[M] = &[
    M { name: "general.get_version", request: "GetVersion", ..NONE },
    M { name: "general.get_stats", request: "GetStats", ..NONE },
    M { name: "general.trigger_hotkey", request: "TriggerHotkeyByName", req: &[Arg::Str("hotkeyName")], ..NONE },
    M { name: "studio.get_mode", request: "GetStudioModeEnabled", ..NONE },
    M { name: "studio.set_mode", request: "SetStudioModeEnabled", req: &[Arg::Bool("studioModeEnabled")], ..NONE },
    M { name: "scene.list", request: "GetSceneList", ..NONE },
    M { name: "scene.get_current", request: "GetCurrentProgramScene", ..NONE },
    M { name: "scene.set_current", request: "SetCurrentProgramScene", req: &[Arg::Str("sceneName")], ..NONE },
    M { name: "scene.get_preview", request: "GetCurrentPreviewScene", ..NONE },
    M { name: "scene.set_preview", request: "SetCurrentPreviewScene", req: &[Arg::Str("sceneName")], ..NONE },
    M { name: "scene.create", request: "CreateScene", req: &[Arg::Str("sceneName")], ..NONE },
    M { name: "scene.remove", request: "RemoveScene", req: &[Arg::Str("sceneName")], ..NONE },
    M { name: "scene_item.list", request: "GetSceneItemList", req: &[Arg::Str("sceneName")], ..NONE },
    M { name: "scene_item.get_enabled", request: "GetSceneItemEnabled", req: &[Arg::Str("sceneName"), Arg::Num("sceneItemId")], ..NONE },
    M { name: "scene_item.set_enabled", request: "SetSceneItemEnabled", req: &[Arg::Str("sceneName"), Arg::Num("sceneItemId"), Arg::Bool("sceneItemEnabled")], ..NONE },
    M { name: "scene_item.get_transform", request: "GetSceneItemTransform", req: &[Arg::Str("sceneName"), Arg::Num("sceneItemId")], ..NONE },
    M { name: "scene_item.set_transform", request: "SetSceneItemTransform", req: &[Arg::Str("sceneName"), Arg::Num("sceneItemId"), Arg::Obj("sceneItemTransform")], ..NONE },
    M { name: "scene_item.get_index", request: "GetSceneItemIndex", req: &[Arg::Str("sceneName"), Arg::Num("sceneItemId")], ..NONE },
    M { name: "scene_item.set_index", request: "SetSceneItemIndex", req: &[Arg::Str("sceneName"), Arg::Num("sceneItemId"), Arg::Num("sceneItemIndex")], ..NONE },
    M { name: "input.list", request: "GetInputList", opt: &[Arg::Str("inputKind")], ..NONE },
    M { name: "input.get_mute", request: "GetInputMute", req: &[Arg::Str("inputName")], ..NONE },
    M { name: "input.set_mute", request: "SetInputMute", req: &[Arg::Str("inputName"), Arg::Bool("inputMuted")], ..NONE },
    M { name: "input.toggle_mute", request: "ToggleInputMute", req: &[Arg::Str("inputName")], ..NONE },
    M { name: "input.get_volume", request: "GetInputVolume", req: &[Arg::Str("inputName")], ..NONE },
    M { name: "input.set_volume", request: "SetInputVolume", req: &[Arg::Str("inputName")], opt: &[Arg::Num("inputVolumeDb"), Arg::Num("inputVolumeMul")], ..NONE },
    M { name: "input.create", request: "CreateInput", req: &[Arg::Str("sceneName"), Arg::Str("inputName"), Arg::Str("inputKind")], opt: &[Arg::Obj("inputSettings"), Arg::Bool("sceneItemEnabled")], ..NONE },
    M { name: "input.remove", request: "RemoveInput", req: &[Arg::Str("inputName")], ..NONE },
    M { name: "input.get_settings", request: "GetInputSettings", req: &[Arg::Str("inputName")], ..NONE },
    M { name: "input.set_settings", request: "SetInputSettings", req: &[Arg::Str("inputName"), Arg::Obj("inputSettings")], opt: &[Arg::Bool("overlay")], ..NONE },
    M { name: "input.get_monitor_type", request: "GetInputAudioMonitorType", req: &[Arg::Str("inputName")], ..NONE },
    M { name: "input.set_monitor_type", request: "SetInputAudioMonitorType", req: &[Arg::Str("inputName"), Arg::Str("monitorType")], ..NONE },
    M { name: "stream.get_status", request: "GetStreamStatus", ..NONE },
    M { name: "stream.start", request: "StartStream", ..NONE },
    M { name: "stream.stop", request: "StopStream", ..NONE },
    M { name: "stream.toggle", request: "ToggleStream", ..NONE },
    M { name: "stream.send_caption", request: "SendStreamCaption", req: &[Arg::Str("captionText")], ..NONE },
    M { name: "record.get_status", request: "GetRecordStatus", ..NONE },
    M { name: "record.start", request: "StartRecord", ..NONE },
    M { name: "record.stop", request: "StopRecord", ..NONE },
    M { name: "record.toggle", request: "ToggleRecord", ..NONE },
    M { name: "record.pause", request: "PauseRecord", ..NONE },
    M { name: "record.resume", request: "ResumeRecord", ..NONE },
    M { name: "record.toggle_pause", request: "ToggleRecordPause", ..NONE },
    M { name: "replay_buffer.get_status", request: "GetReplayBufferStatus", ..NONE },
    M { name: "replay_buffer.start", request: "StartReplayBuffer", ..NONE },
    M { name: "replay_buffer.stop", request: "StopReplayBuffer", ..NONE },
    M { name: "replay_buffer.toggle", request: "ToggleReplayBuffer", ..NONE },
    M { name: "replay_buffer.save", request: "SaveReplayBuffer", ..NONE },
    M { name: "media.get_status", request: "GetMediaInputStatus", req: &[Arg::Str("inputName")], ..NONE },
    M { name: "media.play", extra: &[("mediaAction", "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY")], ..MEDIA },
    M { name: "media.pause", extra: &[("mediaAction", "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE")], ..MEDIA },
    M { name: "media.restart", extra: &[("mediaAction", "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART")], ..MEDIA },
    M { name: "media.stop", extra: &[("mediaAction", "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP")], ..MEDIA },
    M { name: "media.next", extra: &[("mediaAction", "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_NEXT")], ..MEDIA },
    M { name: "media.previous", extra: &[("mediaAction", "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PREVIOUS")], ..MEDIA },
    M { name: "media.set_time", request: "SetMediaInputCursor", req: &[Arg::Str("inputName"), Arg::Num("mediaCursor")], ..NONE },
    M { name: "transition.list", request: "GetSceneTransitionList", ..NONE },
    M { name: "transition.get_current", request: "GetCurrentSceneTransition", ..NONE },
    M { name: "transition.set_current", request: "SetCurrentSceneTransition", req: &[Arg::Str("transitionName")], ..NONE },
    M { name: "transition.set_duration", request: "SetCurrentSceneTransitionDuration", req: &[Arg::Num("transitionDuration")], ..NONE },
    M { name: "transition.trigger", request: "TriggerStudioModeTransition", ..NONE },
    M { name: "filter.list", request: "GetSourceFilterList", req: &[Arg::Str("sourceName")], ..NONE },
    M { name: "filter.set_enabled", request: "SetSourceFilterEnabled", req: &[Arg::Str("sourceName"), Arg::Str("filterName"), Arg::Bool("filterEnabled")], ..NONE },
    M { name: "filter.get", request: "GetSourceFilter", req: &[Arg::Str("sourceName"), Arg::Str("filterName")], ..NONE },
    M { name: "filter.set_settings", request: "SetSourceFilterSettings", req: &[Arg::Str("sourceName"), Arg::Str("filterName"), Arg::Obj("filterSettings")], opt: &[Arg::Bool("overlay")], ..NONE },
    M { name: "filter.create", request: "CreateSourceFilter", req: &[Arg::Str("sourceName"), Arg::Str("filterName"), Arg::Str("filterKind")], opt: &[Arg::Obj("filterSettings")], ..NONE },
    M { name: "filter.remove", request: "RemoveSourceFilter", req: &[Arg::Str("sourceName"), Arg::Str("filterName")], ..NONE },
    M { name: "virtual_cam.get_status", request: "GetVirtualCamStatus", ..NONE },
    M { name: "virtual_cam.start", request: "StartVirtualCam", ..NONE },
    M { name: "virtual_cam.stop", request: "StopVirtualCam", ..NONE },
    M { name: "virtual_cam.toggle", request: "ToggleVirtualCam", ..NONE },
    M { name: "screenshot.get", request: "GetSourceScreenshot", req: &[Arg::Str("sourceName")], opt: &[Arg::Str("imageFormat"), Arg::Num("imageWidth"), Arg::Num("imageHeight")], extra: &[("imageFormat", "png")] },
];

/// Hub call → (obs-websocket requestType, requestData).
fn map_call(method: &str, params: &Value) -> Result<(String, Option<Value>), RpcError> {
    // Hub calls with an object; tolerate a single positional object too.
    let params = match params {
        Value::Array(items) if items.first().is_some_and(Value::is_object) => &items[0],
        p => p,
    };

    if method == "obs.call" {
        let request = Arg::Str("requestType")
            .pick(params)
            .ok_or_else(|| missing("requestType"))?;
        let data = params.get("requestData").filter(|d| d.is_object()).cloned();
        return Ok((request.as_str().unwrap_or_default().to_owned(), data));
    }

    let m = METHODS
        .iter()
        .find(|m| m.name == method)
        .ok_or_else(|| RpcError::method_not_found(method))?;
    let mut data = Map::new();
    for (k, v) in m.extra {
        data.insert((*k).to_owned(), json!(v));
    }
    for arg in m.req {
        data.insert(
            arg.name().to_owned(),
            arg.pick(params).ok_or_else(|| missing(arg.name()))?,
        );
    }
    for arg in m.opt {
        if let Some(v) = arg.pick(params) {
            data.insert(arg.name().to_owned(), v);
        }
    }
    if m.name == "input.set_volume"
        && !data.contains_key("inputVolumeDb")
        && !data.contains_key("inputVolumeMul")
    {
        return Err(RpcError::invalid_params(
            "Missing parameter 'inputVolumeDb' (or 'inputVolumeMul')",
        ));
    }
    Ok((
        m.request.to_owned(),
        (!data.is_empty()).then_some(Value::Object(data)),
    ))
}

fn missing(name: &str) -> RpcError {
    RpcError::invalid_params(format!("Missing parameter '{name}'"))
}

// ── Hub side ─────────────────────────────────────────────────────────

struct Bridge {
    obs: Arc<Mutex<Option<ObsClient>>>,
}

impl Handler for Bridge {
    fn call(&self, method: &str, params: Value) -> MethodFuture {
        let mapped = map_call(method, &params);
        let obs = self.obs.lock().unwrap().clone();
        Box::pin(async move {
            let (request, data) = mapped?;
            let Some(obs) = obs else {
                return Err(RpcError::new(-32000, "OBS is not connected"));
            };
            obs.request(&request, data).await
        })
    }

    fn subscribe(&self, event: &str) -> MethodFuture<bool> {
        let known = EVENTS.iter().any(|(r, _)| *r == event);
        if !known {
            log::warn!("hub asked for unknown event {event}");
        }
        Box::pin(async move { known })
    }
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    let cli = Cli::parse();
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

    let obs = Arc::new(Mutex::new(None));
    let hub = HubConnection::new(
        HubOptions {
            url: cli.rawtoh_ws,
            identity,
            label: Some("obs".into()),
        },
        Bridge { obs: obs.clone() },
    );
    // The bridge may start with the streamer's machine, before the network is up.
    while let Err(err) = hub.start().await {
        log::error!("hub: {err} — retrying in 10s");
        tokio::time::sleep(Duration::from_secs(10)).await;
    }

    let obs_loop = {
        let hub = hub.clone();
        let on_event: obs::EventCallback = Arc::new(move |event, data| {
            if let Some(name) = rawtoh_event(event) {
                hub.emit(name, data, None);
            }
        });
        async move {
            // OBS is usually closed when we start: retry quietly, log on change only.
            let mut last_err = String::new();
            loop {
                match ObsClient::connect(
                    &cli.obs_url,
                    cli.obs_password.as_deref(),
                    on_event.clone(),
                )
                .await
                {
                    Ok(client) => {
                        last_err.clear();
                        *obs.lock().unwrap() = Some(client.clone());
                        client.wait_closed().await;
                        *obs.lock().unwrap() = None;
                        log::warn!("OBS disconnected, waiting for it to come back");
                    }
                    Err(err) => {
                        let msg = format!("{err:#}");
                        if msg != last_err {
                            log::warn!("OBS unreachable at {}: {msg}", cli.obs_url);
                            last_err = msg;
                        }
                    }
                }
                tokio::time::sleep(Duration::from_secs(5)).await;
            }
        }
    };

    let mut status = hub.status();
    tokio::select! {
        _ = obs_loop => Ok(()),
        _ = async {
            while status.changed().await.is_ok() {
                if let Some(reason) = status.borrow().reason {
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

    fn names(items: &[Value]) -> Vec<&str> {
        let mut v: Vec<&str> = items.iter().map(|x| x["name"].as_str().unwrap()).collect();
        v.sort_unstable();
        v
    }

    fn call(method: &str, params: Value) -> Result<(String, Option<Value>), RpcError> {
        map_call(method, &params)
    }

    /// manifest.json (copied from module-obs) is what the hub sees; the tables are what we serve.
    #[test]
    fn manifest_matches_tables() {
        let manifest: Value = serde_json::from_str(include_str!("../manifest.json")).unwrap();
        let mut methods: Vec<&str> = METHODS.iter().map(|m| m.name).chain(["obs.call"]).collect();
        methods.sort_unstable();
        assert_eq!(names(manifest["methods"].as_array().unwrap()), methods);
        let mut events: Vec<&str> = EVENTS.iter().map(|(r, _)| *r).collect();
        events.sort_unstable();
        assert_eq!(names(manifest["x-events"].as_array().unwrap()), events);
    }

    #[test]
    fn map_call_builds_obs_requests() {
        assert_eq!(
            call("scene.list", json!({})).unwrap(),
            ("GetSceneList".into(), None)
        );
        assert_eq!(
            call("media.play", json!({ "inputName": "Intro" })).unwrap(),
            (
                "TriggerMediaInputAction".into(),
                Some(
                    json!({ "inputName": "Intro", "mediaAction": "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY" })
                )
            )
        );
        assert_eq!(
            call(
                "screenshot.get",
                json!([{ "sourceName": "Cam", "imageFormat": "jpg" }])
            )
            .unwrap(),
            (
                "GetSourceScreenshot".into(),
                Some(json!({ "sourceName": "Cam", "imageFormat": "jpg" }))
            )
        );
        assert_eq!(
            call("obs.call", json!({ "requestType": "GetVersion" })).unwrap(),
            ("GetVersion".into(), None)
        );
        assert_eq!(
            call("scene.set_current", json!({ "sceneName": "" }))
                .unwrap_err()
                .code,
            -32602
        );
        assert_eq!(
            call("input.set_volume", json!({ "inputName": "Mic" }))
                .unwrap_err()
                .code,
            -32602
        );
        assert_eq!(
            call(
                "scene_item.set_enabled",
                json!({ "sceneName": "A", "sceneItemId": 3, "sceneItemEnabled": "yes" })
            )
            .unwrap_err()
            .code,
            -32602
        );
        assert_eq!(
            call(
                "input.set_settings",
                json!({ "inputName": "TTS", "inputSettings": { "text": "hi" } })
            )
            .unwrap(),
            (
                "SetInputSettings".into(),
                Some(json!({ "inputName": "TTS", "inputSettings": { "text": "hi" } }))
            )
        );
        assert_eq!(
            call(
                "input.set_settings",
                json!({ "inputName": "TTS", "inputSettings": "hi" })
            )
            .unwrap_err()
            .code,
            -32602
        );
        assert_eq!(call("nope", json!({})).unwrap_err().code, -32601);
        assert_eq!(
            rawtoh_event("StreamStateChanged"),
            Some("stream.state_changed")
        );
    }
}
