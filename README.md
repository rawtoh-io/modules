# Rawtoh modules

First-party [Rawtoh](https://rawtoh.io) modules and the libraries to write your own.

| Path | What |
|---|---|
| [`modules/board`](modules/board) | Interactive boards: drag & drop elements, real-time updates, hub media library |
| [`modules/twitch`](modules/twitch) | Twitch: chat, moderation, EventSub, polls, predictions… |
| [`modules/obs`](modules/obs) | OBS Studio, bridged from the streamer's browser |
| [`modules/cron`](modules/cron) | Scheduled `cron.tick` events |
| [`modules/discord`](modules/discord) | Discord bot: messages, reactions, roles, slash commands |
| [`modules/x`](modules/x) | X: posts, likes, reposts, DMs (BYOK app per organization) |
| [`modules/web-midi`](modules/web-midi) | MIDI controllers from a browser tab (Web MIDI), no backend |
| [`modules/local-obs`](modules/local-obs) | Local binary bridging obs-websocket to the hub (Rust) |
| [`modules/local-midi`](modules/local-midi) | Local binary for MIDI devices (Rust) |
| [`modules/local-minecraft`](modules/local-minecraft) | Local binary driving a Minecraft Java server over RCON (Rust) |
| [`modules/fake-rust`](modules/fake-rust) | Load generator emitting fake events, for testing (Rust) |
| [`packages/sdk-ts`](packages/sdk-ts) | `@rawtoh/module-sdk` — hub connection, enrollment, SSO (npm) |
| [`packages/sdk-rust`](packages/sdk-rust) | `rawtoh-module-sdk` — headless Rust counterpart |
| [`packages/ui`](packages/ui) | `@rawtoh/module-ui` — admin shell and UI primitives (npm) |

## Dev

```bash
bun install                      # whole workspace, from anywhere in the repo
cd modules/twitch
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d
bun run db:migrate
bun run dev
```

Modules consume `packages/sdk-ts` and `packages/ui` as `workspace:*`: a breaking
change in a package fails the modules' typecheck in the same pull request.

From the root: `bun run typecheck`, `bun run build`, `bun run test` (Turborepo),
`cargo test` (Rust SDK and local modules; `local-midi` needs `alsa-lib-devel` on
Fedora, `libasound2-dev` on Debian/Ubuntu). Local Rust modules use
`packages/sdk-rust` straight from the workspace.

## CI

`.github/workflows/ci.yml` checks every pull request (TypeScript + Rust). On
`main` it builds only the images whose module (or `packages/sdk-ts` /
`packages/ui`) changed, pushes them to GHCR as `module-<module>-<api|web>`, and
deploys the touched modules to k3s.

Local Rust modules are released by `.github/workflows/release.yml`: a tag
`<module>-v<version>` (e.g. `local-obs-v0.2.0`) publishes binaries for Linux,
macOS and Windows.

Docker images are built from the repository root:
`docker build -f docker/api.Dockerfile --build-arg MODULE=twitch .`

## License

[Apache-2.0](LICENSE). The license covers the code, not the Rawtoh name or logo.
