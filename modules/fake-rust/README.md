# module-fake-rust

Load generator for a Rawtoh hub, built on `rawtoh-module-sdk`. It enrolls like
any module, accepts every event subscription, and once the hub subscribes
(a trigger on `chat.message`, say) it emits a random burst of fake chat
messages every second — `--min`..`--max`, default 1..200 — in module-twitch's
`chat.message` shape. Any event name works; the payload is always a chat message.

```bash
# Hub UI → Module → Instances → create an instance with manifest.json → copy the token
module-fake-rust --state-dir ~/.config/rawtoh-fake --enroll rth_e_...
# then create a trigger on chat.message and watch the hub
module-fake-rust --state-dir ~/.config/rawtoh-fake --min 50 --max 500
```

| Flag           | Env                   | Default                  |
| -------------- | --------------------- | ------------------------ |
| `--rawtoh-api` | `RAWTOH_API_URL`      | `https://app.rawtoh.io`  |
| `--rawtoh-ws`  | `RAWTOH_WS_URL`       | `wss://rpc.rawtoh.io`    |
| `--enroll`     | `RAWTOH_ENROLL_TOKEN` | one-shot, re-enrolls     |
| `--state-dir`  | `STATE_DIR`           | `./state`                |
| `--min`        | `MIN`                 | `1`                      |
| `--max`        | `MAX`                 | `200`                    |

Logs one line per second: burst size and running total. Ctrl-C stops it.

The SDK comes from `packages/sdk-rust` in this repository (Cargo workspace).

```bash
cargo test
```
