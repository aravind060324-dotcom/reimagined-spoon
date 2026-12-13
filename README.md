# Universal Google Workspace Integration MCP Server

Client-agnostic **Model Context Protocol** server that exposes two tools to any MCP-compatible agent (Cursor, Claude Desktop, LangChain, custom SDKs):

| Tool | Purpose |
|------|---------|
| `send_email` | Send email via Resend, SMTP, or Gmail API |
| `append_to_google_doc` | Append text to a Google Doc (Docs API) |

Transports: **`stdio`** (default, IDE/local) and **Streamable HTTP** (`/mcp` + Bearer auth).

See [architecture.md](./architecture.md) and [mcp_server_problem_statement.md](./mcp_server_problem_statement.md) for the full design.

## Quick start

```bash
npm install
cp .env.example .env   # fill in secrets
npm run build
```

### Google OAuth (`credentials.json` → `token.json`)

Your Desktop OAuth client JSON belongs at the project root as `credentials.json` (gitignored).

```bash
npm run auth:google
```

This opens a browser, requests Docs + Gmail send scopes, and writes `token.json`. Re-run if the refresh token is revoked.

### stdio (Cursor / local agents)

```bash
npm start
# or during development:
npm run dev
```

Cursor `mcp.json` (adjust paths):

```json
{
  "mcpServers": {
    "workspace-actions": {
      "command": "node",
      "args": ["C:/path/to/Review Agent MCP Server/dist/index.js"],
      "env": {
        "EMAIL_PROVIDER": "resend",
        "EMAIL_API_KEY": "re_xxx",
        "EMAIL_FROM": "noreply@yourdomain.com",
        "GOOGLE_APPLICATION_CREDENTIALS": "C:/path/to/credentials.json"
      }
    }
  }
}
```

Dev without building: use `npx` + `tsx` pointing at `src/index.ts` (see `examples/cursor-mcp.json`).

### Streamable HTTP (remote / multi-agent)

```bash
set MCP_AUTH_TOKEN=your-long-secret
npm run start:http
# → http://127.0.0.1:8000/mcp
```

Clients must send `Authorization: Bearer <MCP_AUTH_TOKEN>`.

## Environment

| Variable | Required for | Description |
|----------|--------------|-------------|
| `EMAIL_PROVIDER` | email | `resend` (default), `smtp`, or `gmail` |
| `EMAIL_FROM` | email | From address |
| `EMAIL_API_KEY` | Resend | Resend API key |
| `SMTP_*` | SMTP | Host, port, user, pass, secure |
| `GOOGLE_CREDENTIALS_PATH` | Docs / Gmail OAuth | Optional path to Desktop `credentials.json` (default: project root) |
| `GOOGLE_TOKEN_PATH` | Docs / Gmail OAuth | Optional path to `token.json` (created by `npm run auth:google`) |
| `MCP_AUTH_TOKEN` | HTTP | Bearer token for `/mcp` |

## Tools

### `send_email`

```json
{
  "to": "user@example.com",
  "subject": "Hello",
  "body": "Plain text or <b>HTML</b>",
  "cc": ["other@example.com"]
}
```

Returns `{ messageId, status, provider, ... }`.

### `append_to_google_doc`

```json
{
  "document_id": "1abc...",
  "content": "Notes from the agent",
  "add_timestamp": true
}
```

Returns `{ title, url, documentId }`. Appends at end of document; never overwrites.

## Custom agent example

```bash
npm run example:stdio
```

Lists tools over stdio. Set `DEMO_SEND_EMAIL=1` / `DEMO_APPEND_DOC=1` + `DEMO_DOCUMENT_ID` to exercise live calls.

## Project layout

```
src/
  index.ts                 # CLI: --transport stdio|http --port
  config/env.ts
  mcp/server.ts            # McpServer + tool registration
  mcp/schemas.ts           # Zod schemas
  tools/                   # send_email, append_to_google_doc
  adapters/email/          # Resend, SMTP, Gmail
  adapters/google_docs/
  transport/stdio.ts
  transport/http.ts
  errors/map.ts            # isError: true mapping
```

## Acceptance checklist

- [ ] Cursor and a custom client both see identical `tools/list` schemas
- [ ] Server works on stdio and on `http://host:port/mcp`
- [ ] `send_email` returns a delivery confirmation
- [ ] `append_to_google_doc` appends without wiping content
- [ ] Bad input / bad Bearer / upstream errors return `isError` or HTTP 401 without crashing
