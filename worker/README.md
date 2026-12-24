# Cloudflare Worker deployment (optional)

For a new account, copy `wrangler.toml.example` to `wrangler.toml` and replace the resource-ID placeholders with your own resources before deploying. This deployment path is unverified in the current source release.

The local Node server (`server.js`) is the primary runtime and is NOT touched by
this folder. Everything here is additive: run it only when you want a public
copy on Cloudflare. Local / LAN / Iranian VPS usage stays exactly the same
(`node server.js`).

## What runs where

| Piece            | Local server        | Cloudflare Worker            |
|------------------|---------------------|------------------------------|
| HTTP + API       | `server.js`         | `worker/src/index.js`        |
| Realtime         | SSE in-process      | Durable Object `Hub` (SSE + WebSocket) |
| Data             | `data.json`         | D1 (`schema.sql`)            |
| Uploads          | `uploads/`          | KV namespace `MEDIA` or R2 bucket `messenger-chat-files`  |
| Web client       | `public/`           | same `public/` via Assets    |

## One-time setup

Shortcut: `sh deploy.sh` (or double-click `deploy.cmd` on Windows) does every
step below in order — login, D1, schema, token secret, deploy — and runs
`wrangler` through `npx`, so nothing has to be installed globally. Use
`sh deploy.sh --schema` to only (re)create tables and `sh deploy.sh --dev` for
the local Worker runtime. The manual sequence:

```bash
npm i -g wrangler
wrangler login

# 1) database
wrangler d1 create messenger-chat-db
# copy the printed database_id into wrangler.toml
wrangler d1 execute messenger-chat-db --remote --file=./schema.sql

# 2) file bucket
wrangler kv namespace create MEDIA   # or, if R2 is enabled: wrangler r2 bucket create messenger-chat-files

# 3) token secret (optional; auto-generated in D1 if omitted)
wrangler secret put TOKEN_SECRET

# 4) deploy
cd worker
wrangler deploy
```

Then in the Cloudflare dashboard: Workers & Pages -> your worker -> Settings ->
Domains & Routes -> Add custom domain (your own domain). HTTPS and WebSocket
work automatically, no certificate work needed.

## Local test against the Worker runtime

```bash
cd worker
wrangler dev            # http://127.0.0.1:8787
```

## Ported routes

`/api/health`, `/api/config`, `/api/register`, `/api/login`, `/api/recover`,
`/api/me`, `/api/sync`, `/api/chats`, `/api/messages` (GET + POST),
`/api/v1/events` (SSE and WebSocket), `/api/read`, `/api/react`, `/api/edit`,
`/api/delete`, `/api/pin`, `/api/pref`, `/api/typing`, `/api/chat`,
`/api/upload`, `/uploads/*`, `/api/users`.

Anything not ported answers `501 route not ported yet: <path>` so the client can
fall back gracefully instead of failing silently. Stickers, folders, polls
voting, admin panel, calls and voice are still local-only.

## Notes

- Passwords and the 12-word recovery phrase are stored as SHA-256 digests.
- Tokens are HMAC-SHA256 signed (`userId.timestamp.signature`).
- One Durable Object per user inbox (`u:<userId>`) fans out chat events.
- The Worker never reads or writes `data.json`, so the two runtimes can run side
  by side with separate data.
