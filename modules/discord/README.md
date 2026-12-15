# module-discord

Rawtoh module for Discord: one global Rawtoh bot that org owners add to their servers. Each server becomes a Rawtoh instance exposing JSON-RPC methods (messages, reactions, roles, DMs) and events (messages, reactions, member join/leave, slash commands).

- Methods and events: [`manifest.json`](manifest.json)
- Architecture and conventions: [`AGENTS.md`](AGENTS.md)
- Deployment: [`DEPLOYMENT.md`](DEPLOYMENT.md)

## Dev

```bash
cp .env.example .env    # fill DISCORD_* and ENCRYPTION_KEY
docker compose -f docker-compose.dev.yml up -d
bun install
bun run db:migrate
bun run dev             # API :11000, web :11001
```
