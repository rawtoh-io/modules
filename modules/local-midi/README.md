# module-local-midi

Bridges a MIDI controller plugged into this machine to a Rawtoh hub, built on
`rawtoh-module-sdk`. Notes, CC and pitch bend go up as events; the `midi.*`
methods write back to the controller (motorized faders, pad LEDs, encoder rings).

```bash
sudo dnf install alsa-lib-devel        # Linux build dep (apt: libasound2-dev)
module-local-midi --list                     # show ports
# Hub UI → Module → Instances → create an instance with manifest.json → copy the token
module-local-midi --state-dir ~/.config/rawtoh-midi --input "X-Touch" --enroll rth_e_...
module-local-midi --state-dir ~/.config/rawtoh-midi --input "X-Touch"
```

| Event / method    | Payload / params                       |
| ----------------- | -------------------------------------- |
| `midi.note`       | `channel` 1-16, `note`, `velocity` (+ `on` on events) |
| `midi.cc`         | `channel`, `controller`, `value` 0-127 |
| `midi.pitch_bend` | `channel`, `value` -8192..8191         |
| `midi.raw`        | method only: `bytes` (SysEx included)  |

| Flag           | Env                   | Default                         |
| -------------- | --------------------- | ------------------------------- |
| `--rawtoh-api` | `RAWTOH_API_URL`      | `https://app.rawtoh.io`         |
| `--rawtoh-ws`  | `RAWTOH_WS_URL`       | `wss://rpc.rawtoh.io`           |
| `--enroll`     | `RAWTOH_ENROLL_TOKEN` | one-shot, re-enrolls            |
| `--state-dir`  | `STATE_DIR`           | `./state`                       |
| `--input`      | `MIDI_INPUT`          | first port (name substring)     |
| `--output`     | `MIDI_OUTPUT`         | `--input`'s pattern, else first |

Ports are opened at startup: replug the controller → restart. `RUST_LOG=debug`
logs every message.

```bash
cargo test
```
