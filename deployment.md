# Deploying on Railway

Guide for hosting this MCP server on [Railway](https://railway.app) using **Streamable HTTP** (`/mcp`). Local IDE use still prefers `stdio`; cloud deploy must use HTTP so remote agents can reach a public URL.

## Prerequisites

- A [Railway](https://railway.app) account
- This repo pushed to GitHub / GitLab / Bitbucket (or ready to deploy from the Railway CLI)
- Email credentials for at least one provider (`resend`, `smtp`, or `gmail`)
- Google OAuth Desktop client: local `credentials.json` + `token.json` from `npm run auth:google` (required for Docs / Gmail API)
- A strong random value for `MCP_AUTH_TOKEN` (Bearer auth on `/mcp`)

## How Railway runs this app

| Setting | Value |
|---------|--------|
| Runtime | Node.js ≥ 18 |
| Build | `npm install && npm run build` |
| Start | HTTP transport bound to `0.0.0.0` and Railway’s `PORT` |
| Public path | `https://<your-app>.up.railway.app/mcp` |
| Health | `GET /health` → `{ "status": "ok", "transport": "http" }` |

Railway injects `PORT`. The server defaults to `127.0.0.1:8000`, which is wrong in a container — always set host/port as below.

---

## 1. Prepare Google credentials offline

Railway cannot run the interactive browser OAuth flow. Authorize once on your machine, then ship the resulting files as secrets.

```bash
# In the project root, with credentials.json present:
npm install
npm run auth:google
# → writes token.json
```

Keep `credentials.json` and `token.json` out of git. You will paste their contents into Railway variables (see step 3).

---

## 2. Create the Railway project

### Option A — Dashboard

1. Open [Railway](https://railway.app/new) → **New Project** → **Deploy from GitHub repo** (or empty project + connect later).
2. Select this repository.
3. Open the service → **Settings**.

### Option B — CLI

```bash
npm i -g @railway/cli
railway login
railway init
railway link   # if the project already exists
railway up
```

---

## 3. Configure build & start

In the service **Settings → Build / Deploy**:

| Field | Recommended value |
|-------|-------------------|
| **Builder** | Railpack / Nixpacks (default) is fine — no Dockerfile required |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | See below |
| **Watch Paths** | optional; leave default |

### Start command (required)

Write credential files from env, then start HTTP on all interfaces and Railway’s port:

```bash
node --input-type=module -e "import fs from 'node:fs'; if (process.env.GOOGLE_CREDENTIALS_JSON) fs.writeFileSync('credentials.json', process.env.GOOGLE_CREDENTIALS_JSON); if (process.env.GOOGLE_TOKEN_JSON) fs.writeFileSync('token.json', process.env.GOOGLE_TOKEN_JSON);" && node dist/index.js --transport http --host 0.0.0.0 --port $PORT
```

PowerShell note: the `$PORT` form is for Railway’s Linux shell. Do not paste this into Windows PowerShell as the deploy command — set it in the Railway UI / `railway.toml`.

### Optional `railway.toml`

You can commit this at the repo root so settings travel with the code:

```toml
[build]
buildCommand = "npm install && npm run build"

[deploy]
startCommand = "node --input-type=module -e \"import fs from 'node:fs'; if (process.env.GOOGLE_CREDENTIALS_JSON) fs.writeFileSync('credentials.json', process.env.GOOGLE_CREDENTIALS_JSON); if (process.env.GOOGLE_TOKEN_JSON) fs.writeFileSync('token.json', process.env.GOOGLE_TOKEN_JSON);\" && node dist/index.js --transport http --host 0.0.0.0 --port $PORT"
healthcheckPath = "/health"
healthcheckTimeout = 30
restartPolicyType = "ON_FAILURE"
restartPolicyMaxRetries = 5
```

---

## 4. Environment variables

In the service → **Variables**, set:

### Required for HTTP

| Variable | Example | Notes |
|----------|---------|--------|
| `MCP_AUTH_TOKEN` | long random secret | Clients must send `Authorization: Bearer <token>` |
| `MCP_HOST` | `0.0.0.0` | Redundant if you pass `--host` in start command; safe to set |
| `PORT` | *(Railway-managed)* | Do not hardcode; start command uses `$PORT` |

### Email (pick one provider)

**Resend (default)**

| Variable | Example |
|----------|---------|
| `EMAIL_PROVIDER` | `resend` |
| `EMAIL_API_KEY` | `re_xxxx` |
| `EMAIL_FROM` | `noreply@yourdomain.com` |

**SMTP**

| Variable | Example |
|----------|---------|
| `EMAIL_PROVIDER` | `smtp` |
| `EMAIL_FROM` | `noreply@yourdomain.com` |
| `SMTP_HOST` | `smtp.example.com` |
| `SMTP_PORT` | `587` |
| `SMTP_SECURE` | `false` |
| `SMTP_USER` | user |
| `SMTP_PASS` | password |

**Gmail API** (uses the same OAuth `token.json` as Docs)

| Variable | Example |
|----------|---------|
| `EMAIL_PROVIDER` | `gmail` |
| `EMAIL_FROM` | the Google account you authorized |

### Google OAuth files (as JSON strings)

| Variable | Value |
|----------|--------|
| `GOOGLE_CREDENTIALS_JSON` | Full contents of `credentials.json` (single-line or multi-line; Railway supports multiline) |
| `GOOGLE_TOKEN_JSON` | Full contents of `token.json` |

The start command writes these to `./credentials.json` and `./token.json` so the existing OAuth loader works unchanged.

Optional path overrides (usually unnecessary on Railway):

| Variable | Purpose |
|----------|---------|
| `GOOGLE_CREDENTIALS_PATH` | Custom path to credentials file |
| `GOOGLE_TOKEN_PATH` | Custom path to token file |

---

## 5. Networking & health check

1. **Settings → Networking → Generate Domain** (or attach a custom domain).
2. Set **Healthcheck Path** to `/health` if not already set via `railway.toml`.
3. Redeploy after adding variables.

Verify:

```bash
curl https://<your-app>.up.railway.app/health
# {"status":"ok","transport":"http"}
```

`/mcp` without a Bearer token should return **401**.

---

## 6. Connect an MCP client

Endpoint:

```text
https://<your-app>.up.railway.app/mcp
```

Header on every request:

```http
Authorization: Bearer <MCP_AUTH_TOKEN>
```

Use an MCP client that supports **Streamable HTTP** (not `stdio`). Example with the TypeScript SDK pattern:

```ts
// Pseudo-config — exact client API depends on your SDK version
const url = "https://<your-app>.up.railway.app/mcp";
const headers = {
  Authorization: `Bearer ${process.env.MCP_AUTH_TOKEN}`,
};
```

Cursor / Claude Desktop typically spawn **stdio** subprocesses. For those, keep running the server locally, or use a remote MCP bridge/client that speaks Streamable HTTP to Railway.

---

## 7. Redeploy & logs

```bash
railway up
railway logs
```

Or push to the connected git branch and let Railway auto-deploy.

In the dashboard: service → **Deployments** → open the latest → **View Logs**. Startup should include a line like:

```text
MCP Streamable HTTP listening on http://0.0.0.0:<port>/mcp
```

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Deploy healthy but nothing reachable | Bound to `127.0.0.1` | Start with `--host 0.0.0.0` / `MCP_HOST=0.0.0.0` |
| Crash: `MCP_AUTH_TOKEN is required` | Missing var | Set `MCP_AUTH_TOKEN` |
| `Google OAuth credentials not found` | JSON not written | Set `GOOGLE_CREDENTIALS_JSON` / `GOOGLE_TOKEN_JSON`; confirm start command writes files |
| Docs/Gmail fail after weeks | Refresh token revoked | Re-run `npm run auth:google` locally; update `GOOGLE_TOKEN_JSON` |
| Email send fails | Wrong provider config | Match `EMAIL_PROVIDER` to the vars you set (Resend key, SMTP, or Gmail OAuth) |
| HTTP 401 on `/mcp` | Bad/missing Bearer | Send `Authorization: Bearer <exact MCP_AUTH_TOKEN>` |
| Build fails on `tsc` | Node too old / install incomplete | Ensure Node ≥ 18; use `npm install && npm run build` |

Ephemeral filesystem: Railway’s disk is not durable across redeploys. Always inject credentials from env (or a volume) rather than relying on files left from a previous deploy. Token refresh may write `token.json` in-process; if the process restarts without an updated `GOOGLE_TOKEN_JSON`, the original refresh token in that env var is still used — re-auth locally if Google revokes it.

---

## Security checklist

- [ ] `MCP_AUTH_TOKEN` is long, random, and only shared with trusted agents
- [ ] `credentials.json` / `token.json` are never committed; only set as Railway secrets
- [ ] Prefer Resend or SMTP in production if you do not need Gmail send
- [ ] Restrict Google OAuth scopes to what you need (Docs + Gmail send are already minimal in this project)
- [ ] Rotate `MCP_AUTH_TOKEN` if it leaks; redeploy after changing variables

---

## Quick reference

```bash
# Local HTTP smoke test (mirrors Railway shape)
set MCP_AUTH_TOKEN=dev-secret
set MCP_HOST=0.0.0.0
set MCP_PORT=8000
npm run build
node dist/index.js --transport http --host 0.0.0.0 --port 8000

curl http://127.0.0.1:8000/health
curl -i http://127.0.0.1:8000/mcp
# expect 401 without Bearer
```

After Railway deploy:

```text
Health:  https://<your-app>.up.railway.app/health
MCP:     https://<your-app>.up.railway.app/mcp
Auth:    Authorization: Bearer <MCP_AUTH_TOKEN>
```
