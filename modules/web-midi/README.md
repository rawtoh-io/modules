# module-web-midi

`module-local-midi` in a browser tab: Web MIDI in, hub events out, `midi.*`
methods back to the controller. Same `manifest.json`, same payloads. No backend,
no database: the instance identity (Ed25519 key) and port choice live in
`localStorage`. The tab must stay open.

Chrome, Edge or Firefox (no Safari), over https or localhost.

```bash
bun install
bun run dev        # http://localhost:5173
bun run build      # static files in dist/
bun test && bun run typecheck
```

Hub UI → Module → Instances → create an instance with `manifest.json` → paste
the token in the page → pick input / output ports.

## Hosting

`dist/` is static: any host works. The page enrolls straight against the hub
API (`/api/module-enroll` is its one CORS-open route) and connects to
`wss://rpc.rawtoh.io`; both URLs are editable in the page.

The SDK targets Node: `vite.config.ts` aliases `ws` to `src/ws-shim.ts` and
stubs `process.env`.
