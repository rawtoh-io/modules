# module-local-obs

Standalone bridge between OBS Studio and a Rawtoh hub, built on
`rawtoh-module-sdk`. Runs next to OBS on the streamer's machine, talks to
obs-websocket (built into OBS 28+) on one side and to the hub on the other.
Same `manifest.json`, method names, event names and payloads as `module-obs`,
minus the hosted backend and the browser tab.

## Install

Grab the binary for your platform from the
[releases](https://github.com/rawtoh-io/modules/releases) page:
`module-local-obs-<target>` (tags `local-obs-v*`) with target `x86_64-unknown-linux-gnu`,
`aarch64-unknown-linux-gnu`, `x86_64-apple-darwin`, `aarch64-apple-darwin`,
`x86_64-pc-windows-msvc.exe` or `aarch64-pc-windows-msvc.exe`.

The binaries are not code-signed, so the OS warns once:

- **Linux**: `chmod +x module-local-obs-*`, nothing else.
- **macOS**: downloading with `curl -LO <url>` skips Gatekeeper entirely.
  After a browser download, either run
  `xattr -d com.apple.quarantine module-local-obs-*` or go to
  System Settings → Privacy & Security → "Open Anyway" after the first refusal.
- **Windows**: SmartScreen shows "Windows protected your PC". Click
  "More info" → "Run anyway". Once.

## Run

```bash
# OBS → Tools → WebSocket Server Settings: enable, note the password
# Hub UI → Module → Instances → create an instance with manifest.json → copy the token
module-local-obs --state-dir ~/.config/rawtoh-obs --obs-password '...' --enroll rth_e_...
# next runs
module-local-obs --state-dir ~/.config/rawtoh-obs --obs-password '...'
```

| Flag             | Env                   | Default                 |
| ---------------- | --------------------- | ----------------------- |
| `--rawtoh-api`   | `RAWTOH_API_URL`      | `https://app.rawtoh.io` |
| `--rawtoh-ws`    | `RAWTOH_WS_URL`       | `wss://rpc.rawtoh.io`   |
| `--enroll`       | `RAWTOH_ENROLL_TOKEN` | one-shot, re-enrolls    |
| `--state-dir`    | `STATE_DIR`           | `./state`               |
| `--obs-url`      | `OBS_URL`             | `ws://127.0.0.1:4455`   |
| `--obs-password` | `OBS_PASSWORD`        | none                    |

OBS can be closed when the bridge starts, or restart at any time: the bridge
retries every 5 s and reconnects. While OBS is down, hub calls fail with
`-32000 OBS is not connected`. The hub connection reconnects on its own
(SDK); close codes 4000/4001 (disconnect requested / re-enrolled elsewhere)
stop the process.

- **Methods**: the 73 of module-obs (`scene.*`, `scene_item.*`, `input.*`,
  `stream.*`, `record.*`, `replay_buffer.*`, `media.*`, `transition.*`,
  `filter.*`, `virtual_cam.*`, `screenshot.get`, `studio.*`, `general.*`) plus
  `obs.call { requestType, requestData? }` as a generic passthrough.
- **Events**: the 22 of module-obs, payloads forwarded unchanged
  (obs-websocket v5 camelCase).

## Build

```bash
cargo build --release
cargo test   # tables ↔ manifest.json, param mapping, auth vector, scripted obs-websocket server
```

CI checks the whole Cargo workspace on every push. Binaries for every platform
come from `.github/workflows/release.yml`: a `local-obs-v<version>` tag publishes
them as a release, "Run workflow" (module `local-obs`) only uploads artifacts.
