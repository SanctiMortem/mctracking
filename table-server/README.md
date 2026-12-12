# Table server

The realtime server for virtual table games (docs/VIRTUAL_TABLE_PLAN.md, Phase 2): one Cloudflare
Durable Object per table, holding the live game, the hidden cards and the event log.

```
phone ──wss /t/<matchId>──▶ Worker ──▶ Table Durable Object ──(every ~10 s)──▶ Neon table_events
Vercel POST /api/tables ──POST /t/<matchId>/setup (x-table-secret)──▶ same object
```

- `src/table.ts` — the Durable Object: setup, WebSocket hello (Clerk token as the first message), seats,
  seat takeover, routing, SQLite storage, Neon copy, 14-day idle alarm.
- `../game/engine.ts` — the game itself (shared, unit tested). Every message a phone gets is built there
  from `viewFor` / `diffView` / `redact` in `../game/view.ts`; nothing else can put a card in a message.
- `src/neon.ts` — the SQL for `table_events`, `table_seats` and abandoning an idle match.

## Run it locally

```bash
cd table-server
pnpm install
cp .dev.vars.example .dev.vars     # DEV_AUTH=true lets `dev:<userId>` stand in for a Clerk token on localhost
pnpm dev                           # wrangler dev on http://localhost:8787
```

In another terminal:

```bash
cd table-server
pnpm fake-seats -- --url http://127.0.0.1:8787 --seats 4 --steps 500
```

`fake-seats` sets a table up the way Vercel would, connects one socket per seat and checks: draw, shuffle,
look at top N, search; disconnect and reconnect; seat takeover; no drift between every phone's view and a
fresh one after random play; no other seat's hidden cards anywhere in the recorded traffic (saved to
`scratch/traffic-seat<N>.jsonl`).

`scripts/restart-check.cts start`, restart `wrangler dev`, then `… resume`: the table comes back from
Durable Object storage exactly as it was.

To point the app at a local server, set `TABLE_SERVER_URL=http://<your LAN IP>:8787` and
`TABLE_SETUP_SECRET=local-setup-secret` for the API (the phones get the WebSocket address from
`POST /api/tables` / `GET /api/tables`). Locally the phones send real Clerk tokens, so also set
`CLERK_SECRET_KEY` in `.dev.vars`.

## Protocol

Phone → server: `{t:'hello', token, lastSeq?, device?, seat?}` first, then
`{t:'act', id, action}` where `action` is `{kind:'events', events}`, `{kind:'peek', what: {top:n} | 'all' | null}`
or `{kind:'undo'}`; `{t:'ping'}` is answered without waking the object.

Push (build 1.1.0+): `{t:'push', token, locale:'en'|'es', enabled}` registers this seat's Expo push token (kept in
this object's storage only) and `{t:'app', state:'active'|'background'}` says whether the app is open. The table
notifies the seat it waits on (its turn, a priority stop, a question, blockers) after ~8 s away, once per wait,
replacing the last one; see `src/push.ts`. `PUSH_OFF=true` stops sending (local default); `pnpm push-smoke` checks
it against `wrangler dev --var PUSH_OFF:false --var PUSH_URL:http://127.0.0.1:8799/push`.

Server → phone: `welcome` (full view: on every connect, so a reconnect always resyncs), `update` (a patch of
this seat's view + log lines + redacted events, with `ack` for the sender), `reject`, `dup` (a resent request
already done), `presence`, `replaced` (close code 4001: the seat moved to another device), `ended`, `error`.

## Deploying (needs a Cloudflare account — not done yet)

```bash
npx wrangler login
npx wrangler secret put TABLE_SETUP_SECRET   # same value in Vercel
npx wrangler secret put CLERK_SECRET_KEY     # Clerk Production
npx wrangler secret put DATABASE_URL         # Neon PROD: mtg-tracker-prod / wandering-sky — NOT .env.local
npx wrangler deploy
```

Then in Vercel (production): `TABLE_SERVER_URL=https://sliver-table.<account>.workers.dev` and the same
`TABLE_SETUP_SECRET`. Migration 0017 must be applied to prod before the Vercel deploy (see
`db/pending-migrations/0017_virtual_table.sql`).
