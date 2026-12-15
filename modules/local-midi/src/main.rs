// Bridges a local MIDI controller to the hub: incoming notes / CC / pitch
// bend become events, and the midi.* methods write back to the device
// (motorized faders, pad LEDs, encoder rings). Runs on the machine the
// controller is plugged into.

use std::path::PathBuf;
use std::sync::Mutex;

use anyhow::{Context, Result, anyhow};
use clap::Parser;
use midir::{MidiInput, MidiInputPort, MidiOutput, MidiOutputConnection, MidiOutputPort};
use rawtoh_module_sdk::{
    Handler, HubConnection, HubOptions, Identity, MethodFuture, RpcError, enroll,
};
use serde_json::{Value, json};

const IDENTITY_FILE: &str = "identity.json";

#[derive(Parser)]
#[command(
    version,
    about = "Rawtoh MIDI module: controller events to the hub, and back"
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

    /// Print MIDI ports and exit.
    #[arg(long)]
    list: bool,
    /// Input port, matched on a substring of its name. Default: first port.
    #[arg(long, env = "MIDI_INPUT")]
    input: Option<String>,
    /// Output port, same matching. Default: --input's pattern, else first port.
    #[arg(long, env = "MIDI_OUTPUT")]
    output: Option<String>,
}

// ── MIDI ⇄ JSON ──────────────────────────────────────────────────────
// Channels are 1-16 on the JSON side, as controllers and DAWs print them.

/// One incoming MIDI message → (event name, payload). Anything else
/// (clock, SysEx, aftertouch…) is dropped.
fn decode(msg: &[u8]) -> Option<(&'static str, Value)> {
    let (&status, data) = msg.split_first()?;
    let channel = (status & 0x0f) + 1;
    match (status & 0xf0, data) {
        (0x90, &[note, velocity, ..]) => Some((
            "midi.note",
            json!({ "channel": channel, "note": note, "velocity": velocity, "on": velocity > 0 }),
        )),
        (0x80, &[note, velocity, ..]) => Some((
            "midi.note",
            json!({ "channel": channel, "note": note, "velocity": velocity, "on": false }),
        )),
        (0xb0, &[controller, value, ..]) => Some((
            "midi.cc",
            json!({ "channel": channel, "controller": controller, "value": value }),
        )),
        (0xe0, &[lsb, msb, ..]) => Some((
            "midi.pitch_bend",
            json!({ "channel": channel, "value": ((msb as i32) << 7 | lsb as i32) - 8192 }),
        )),
        _ => None,
    }
}

fn int(params: &Value, key: &str, min: i64, max: i64) -> Result<i64, RpcError> {
    params[key]
        .as_i64()
        .filter(|v| (min..=max).contains(v))
        .ok_or_else(|| RpcError::invalid_params(format!("{key}: integer {min}..={max}")))
}

/// Method call → bytes to write to the output port.
fn encode(method: &str, params: &Value) -> Result<Vec<u8>, RpcError> {
    let channel = || int(params, "channel", 1, 16).map(|c| (c - 1) as u8);
    let byte = |key| int(params, key, 0, 127).map(|v| v as u8);
    match method {
        "midi.note" => Ok(vec![0x90 | channel()?, byte("note")?, byte("velocity")?]),
        "midi.cc" => Ok(vec![0xb0 | channel()?, byte("controller")?, byte("value")?]),
        "midi.pitch_bend" => {
            let v = (int(params, "value", -8192, 8191)? + 8192) as u16;
            Ok(vec![0xe0 | channel()?, (v & 0x7f) as u8, (v >> 7) as u8])
        }
        "midi.raw" => params["bytes"]
            .as_array()
            .filter(|a| !a.is_empty())
            .and_then(|a| {
                a.iter()
                    .map(|b| b.as_u64().and_then(|b| u8::try_from(b).ok()))
                    .collect()
            })
            .ok_or_else(|| RpcError::invalid_params("bytes: non-empty array of 0..=255")),
        _ => Err(RpcError::method_not_found(method)),
    }
}

// ── Hub side ─────────────────────────────────────────────────────────

struct Midi {
    out: Option<Mutex<MidiOutputConnection>>,
}

impl Handler for Midi {
    fn call(&self, method: &str, params: Value) -> MethodFuture {
        let res = encode(method, &params).and_then(|bytes| {
            let out = self
                .out
                .as_ref()
                .ok_or_else(|| RpcError::internal("no MIDI output port"))?;
            out.lock()
                .unwrap()
                .send(&bytes)
                .map_err(|e| RpcError::internal(e.to_string()))?;
            Ok(json!({ "ok": true }))
        });
        Box::pin(async move { res })
    }

    fn subscribe(&self, event: &str) -> MethodFuture<bool> {
        let known = matches!(event, "midi.note" | "midi.cc" | "midi.pitch_bend");
        Box::pin(async move { known })
    }
}

fn find_port<P>(ports: Vec<P>, name: impl Fn(&P) -> String, pattern: Option<&str>) -> Option<P> {
    ports
        .into_iter()
        .find(|p| pattern.is_none_or(|pat| name(p).to_lowercase().contains(&pat.to_lowercase())))
}

#[tokio::main]
async fn main() -> Result<()> {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("info")).init();
    let cli = Cli::parse();

    let midi_in = MidiInput::new("rawtoh")?;
    let midi_out = MidiOutput::new("rawtoh")?;
    if cli.list {
        for p in midi_in.ports() {
            println!("in   {}", midi_in.port_name(&p)?);
        }
        for p in midi_out.ports() {
            println!("out  {}", midi_out.port_name(&p)?);
        }
        return Ok(());
    }

    let in_port: MidiInputPort = find_port(
        midi_in.ports(),
        |p| midi_in.port_name(p).unwrap_or_default(),
        cli.input.as_deref(),
    )
    .ok_or_else(|| anyhow!("no MIDI input port matches (try --list)"))?;
    let out_pattern = cli.output.as_deref().or(cli.input.as_deref());
    let out_port: Option<MidiOutputPort> = find_port(
        midi_out.ports(),
        |p| midi_out.port_name(p).unwrap_or_default(),
        out_pattern,
    );
    log::info!("input: {}", midi_in.port_name(&in_port)?);
    let out = match out_port {
        Some(p) => {
            log::info!("output: {}", midi_out.port_name(&p)?);
            Some(Mutex::new(
                midi_out
                    .connect(&p, "rawtoh-out")
                    .map_err(|e| anyhow!("{e}"))?,
            ))
        }
        None => {
            log::warn!("no MIDI output port: midi.* methods will fail");
            None
        }
    };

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

    let hub = HubConnection::new(
        HubOptions {
            url: cli.rawtoh_ws,
            identity,
            label: Some("midi".into()),
        },
        Midi { out },
    );
    hub.start().await.context("hub registration")?;

    // ponytail: ports are opened once; unplugging the controller needs a restart.
    let _input = {
        let hub = hub.clone();
        midi_in
            .connect(
                &in_port,
                "rawtoh-in",
                move |_, msg, _| {
                    if let Some((event, payload)) = decode(msg) {
                        log::debug!("{event} {payload}");
                        hub.emit(event, payload, None);
                    }
                },
                (),
            )
            .map_err(|e| anyhow!("{e}"))?
    };

    let mut status = hub.status();
    tokio::select! {
        _ = status.wait_for(|s| s.reason.is_some()) => anyhow::bail!("hub refused reconnection"),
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

    #[test]
    fn encode_then_decode_round_trips() {
        for (method, params) in [
            (
                "midi.note",
                json!({ "channel": 16, "note": 60, "velocity": 100 }),
            ),
            (
                "midi.cc",
                json!({ "channel": 1, "controller": 7, "value": 127 }),
            ),
            ("midi.pitch_bend", json!({ "channel": 3, "value": -8192 })),
            ("midi.pitch_bend", json!({ "channel": 3, "value": 8191 })),
        ] {
            let (event, mut payload) = decode(&encode(method, &params).unwrap()).unwrap();
            assert_eq!(event, method);
            payload.as_object_mut().unwrap().remove("on");
            assert_eq!(payload, params);
        }
        assert_eq!(decode(&[0x90, 60, 0]).unwrap().1["on"], false);
        assert!(
            encode(
                "midi.cc",
                &json!({ "channel": 0, "controller": 1, "value": 1 })
            )
            .is_err()
        );
        assert!(encode("midi.raw", &json!({ "bytes": [256] })).is_err());
        assert_eq!(
            encode("midi.raw", &json!({ "bytes": [0xf8] })).unwrap(),
            [0xf8]
        );
    }

    #[test]
    fn manifest_lists_every_method_and_event() {
        let manifest: Value = serde_json::from_str(include_str!("../manifest.json")).unwrap();
        for m in manifest["methods"].as_array().unwrap() {
            let name = m["name"].as_str().unwrap();
            assert!(
                !matches!(encode(name, &json!({})), Err(e) if e.code == -32601),
                "{name}"
            );
        }
        let events: Vec<_> = manifest["x-events"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| e["name"].as_str().unwrap())
            .collect();
        assert_eq!(events, ["midi.note", "midi.cc", "midi.pitch_bend"]);
    }
}
