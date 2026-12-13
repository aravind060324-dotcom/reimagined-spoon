# Architecture: Universal Google Workspace Integration MCP Server

## 1. Purpose

This document defines the complete system architecture for a **client-agnostic MCP server** that exposes two standardized tools—`send_email` and `append_to_google_doc`—to any MCP-compatible AI agent (Cursor, Claude Desktop, Windsurf, LangChain, LlamaIndex, custom SDKs).

The server is the single integration surface between AI agents and Google Workspace / email providers. Agents discover and invoke tools via the Model Context Protocol; the server owns authentication, validation, provider calls, and structured results.

---

## 2. Design Principles

| Principle | Implication |
|-----------|-------------|
| **Protocol-first** | Strict MCP JSON-RPC 2.0; no agent-specific adapters |
| **Transport duality** | Identical tool behavior over `stdio` and Streamable HTTP |
| **Self-describing tools** | Rich JSON Schema / Zod / Pydantic so LLMs can call tools reliably |
| **Secrets outside code** | Credentials and tokens only via environment variables |
| **Fail soft** | Upstream/API/auth errors become MCP `isError` results; process stays up |
| **stdout purity (stdio)** | Protocol frames on `stdout` only; diagnostics on `stderr` |

---

## 3. System Context (Block Diagram)

High-level view of who talks to what.

```mermaid
flowchart TB
  subgraph Clients["MCP Clients / AI Agents"]
    IDE["IDE Agents<br/>Cursor · Claude Desktop · Windsurf"]
    CUSTOM["Custom Agents<br/>LangChain · LlamaIndex · LangGraph · CrewAI · SDK clients"]
  end

  subgraph MCPServer["Universal Workspace MCP Server"]
    TRANSPORT["Transport Layer<br/>stdio | Streamable HTTP"]
    PROTOCOL["MCP Protocol Handler<br/>JSON-RPC 2.0"]
    REGISTRY["Tool Registry<br/>tools/list · tools/call"]
    VALIDATE["Schema Validation<br/>Zod / Pydantic / JSON Schema"]
    AUTH["Auth & Secrets<br/>Env-based credentials"]
    EMAIL_SVC["Email Service Adapter"]
    DOCS_SVC["Google Docs Service Adapter"]
  end

  subgraph External["External Providers"]
    GMAIL["Gmail API / Resend / SMTP"]
    GDOCS["Google Docs API"]
  end

  IDE -->|"stdio subprocess"| TRANSPORT
  CUSTOM -->|"stdio or HTTP /mcp"| TRANSPORT
  TRANSPORT --> PROTOCOL --> REGISTRY --> VALIDATE
  VALIDATE --> AUTH
  AUTH --> EMAIL_SVC --> GMAIL
  AUTH --> DOCS_SVC --> GDOCS
```

---

## 4. Logical Component Architecture

```mermaid
flowchart LR
  subgraph Entry["Entrypoint"]
    CLI["CLI / Server Bootstrap<br/>--transport stdio|http<br/>--port"]
  end

  subgraph Core["Core Runtime"]
    SESS["Session Manager"]
    HANDLER["Request Dispatcher"]
    TOOLS["Tool Implementations"]
    ERR["Error Mapper<br/>→ CallToolResult / HTTP status"]
  end

  subgraph Adapters["Provider Adapters"]
    EA["EmailAdapter<br/>interface"]
    GA["GoogleDocsAdapter<br/>interface"]
  end

  subgraph Config["Configuration"]
    ENV["Environment Variables"]
    SCHEMAS["Tool Input Schemas"]
  end

  CLI --> SESS --> HANDLER
  HANDLER --> TOOLS
  TOOLS --> EA
  TOOLS --> GA
  ENV --> CLI
  ENV --> EA
  ENV --> GA
  SCHEMAS --> HANDLER
  HANDLER --> ERR
```

### Component responsibilities

| Component | Responsibility |
|-----------|----------------|
| **CLI / Bootstrap** | Parse `--transport`, `--port`; load env; select transport binding |
| **Transport Layer** | `stdio` JSON-RPC frames or Streamable HTTP (`/mcp`) with optional Bearer auth |
| **Session Manager** | MCP initialize handshake, capability negotiation, session lifecycle |
| **Request Dispatcher** | Route `tools/list`, `tools/call`, and other MCP methods |
| **Schema Validation** | Validate tool arguments before any side effect |
| **Tool Implementations** | Orchestrate `send_email` and `append_to_google_doc` |
| **Email Adapter** | Provider-specific send (Gmail / Resend / SMTP) |
| **Google Docs Adapter** | OAuth/Service Account auth; append at document end index |
| **Error Mapper** | Normalize failures to MCP `CallToolResult` (`isError: true`) or HTTP `401` |

---

## 5. Dual-Transport Architecture

Both transports share the same tool registry and adapters. Only the I/O binding differs.

```mermaid
flowchart TB
  subgraph StdioMode["Mode A: stdio (default)"]
    AGENT1["Agent / IDE"] -->|"spawn process"| PROC["MCP Server Process"]
    PROC -->|"JSON-RPC on stdout"| AGENT1
    PROC -->|"logs on stderr"| LOG1["Diagnostic Logs"]
  end

  subgraph HttpMode["Mode B: Streamable HTTP"]
    AGENT2["Remote / Cloud Agent"] -->|"HTTP + MCP frames<br/>Authorization: Bearer …"| HTTP["HTTP Listener<br/>:port /mcp"]
    HTTP --> CORE2["Shared MCP Core"]
    PROC --> CORE1["Shared MCP Core"]
  end
```

### Transport comparison

| Concern | `stdio` | Streamable HTTP |
|---------|---------|-----------------|
| **Launch** | Client spawns server as subprocess | Server runs as long-lived process |
| **Endpoint** | Process stdin/stdout | `http://<host>:<port>/mcp` |
| **Auth to MCP** | Process isolation / local trust | Bearer token (`MCP_AUTH_TOKEN`) |
| **Logging** | `stderr` only | Structured logs (not protocol channel) |
| **Typical clients** | Cursor, Claude Desktop, local SDK scripts | LangGraph/CrewAI, containers, multi-agent fleets |
| **CLI** | Default (no flag) | `--transport http --port 8000` |

### Protocol integrity (`stdio`)

```
┌─────────────────────────────────────────────────────────┐
│  MCP Server Process                                     │
│                                                         │
│   stdin  ◄── JSON-RPC requests from client              │
│   stdout ──► JSON-RPC responses / notifications ONLY    │
│   stderr ──► info / warn / error diagnostics            │
└─────────────────────────────────────────────────────────┘
```

---

## 6. End-to-End Request Flow

### 6.1 Connection & tool discovery

```mermaid
sequenceDiagram
  participant C as MCP Client / Agent
  participant T as Transport
  participant P as Protocol Handler
  participant R as Tool Registry

  C->>T: Connect (stdio spawn or HTTP /mcp)
  C->>P: initialize
  P-->>C: server capabilities + protocol version
  C->>P: tools/list
  P->>R: enumerate registered tools
  R-->>P: send_email, append_to_google_doc (+ schemas)
  P-->>C: identical JSON schemas (any client)
```

Acceptance: Cursor and a custom MCP client both receive the **same** schemas for both tools.

### 6.2 Tool invocation (generic)

```mermaid
sequenceDiagram
  participant C as MCP Client
  participant P as Protocol Handler
  participant V as Validator
  participant A as Auth Layer
  participant S as Provider Service
  participant E as Error Mapper

  C->>P: tools/call { name, arguments }
  P->>V: validate against tool schema
  alt Invalid input
    V-->>E: validation error
    E-->>C: CallToolResult isError=true
  else Valid
    V->>A: resolve credentials from env
    alt Auth / upstream failure
      A-->>E: auth or API error
      E-->>C: CallToolResult isError=true (or HTTP 401)
    else Success
      A->>S: execute provider operation
      S-->>C: CallToolResult (structured success payload)
    end
  end
```

---

## 7. Tool Flows

### 7.1 `send_email`

**Purpose:** Dispatch email via configured provider; return message ID and delivery status.

```mermaid
flowchart TD
  START([tools/call send_email]) --> VAL{Validate<br/>to · subject · body · cc?}
  VAL -->|fail| ERR1[CallToolResult<br/>isError: true]
  VAL -->|ok| NORM[Normalize recipients<br/>string → string array]
  NORM --> AUTH[Load EMAIL_API_KEY<br/>or Gmail / SMTP creds]
  AUTH --> SEND[Provider send]
  SEND -->|success| OK[CallToolResult<br/>messageId · status]
  SEND -->|failure| ERR2[CallToolResult<br/>isError: true]
```

**Input schema**

| Field | Type | Required | Rules |
|-------|------|----------|-------|
| `to` | `string` \| `string[]` | Yes | Valid email format(s) |
| `subject` | `string` | Yes | Non-empty |
| `body` | `string` | Yes | Plain text or basic HTML |
| `cc` | `string[]` | No | Valid email format(s) |

**Success result (conceptual)**

```json
{
  "content": [
    {
      "type": "text",
      "text": "{\"messageId\":\"…\",\"status\":\"sent\"}"
    }
  ]
}
```

---

### 7.2 `append_to_google_doc`

**Purpose:** Append text to the end of a Google Doc without overwriting existing content.

```mermaid
flowchart TD
  START([tools/call append_to_google_doc]) --> VAL{Validate<br/>document_id · content · add_timestamp?}
  VAL -->|fail| ERR1[CallToolResult<br/>isError: true]
  VAL -->|ok| AUTH[Google OAuth 2.0 or<br/>Service Account<br/>scope: documents]
  AUTH -->|fail| ERR2[CallToolResult<br/>isError: true]
  AUTH -->|ok| GET[Fetch document<br/>end index]
  GET -->|invalid id / API error| ERR3[CallToolResult<br/>isError: true]
  GET -->|ok| TS{add_timestamp?}
  TS -->|true| PRE[Prepend ISO-8601 header]
  TS -->|false| INS
  PRE --> INS[Insert content on new line<br/>at end index]
  INS --> OK[CallToolResult<br/>title · document link]
```

**Input schema**

| Field | Type | Required | Rules |
|-------|------|----------|-------|
| `document_id` | `string` | Yes | ID from Google Doc URL |
| `content` | `string` | Yes | Text block to append |
| `add_timestamp` | `boolean` | No (default `false`) | If true, prepend ISO-8601 timestamp header |

**Google auth scope:** `https://www.googleapis.com/auth/documents`

**Success result (conceptual)**

```json
{
  "content": [
    {
      "type": "text",
      "text": "{\"title\":\"…\",\"url\":\"https://docs.google.com/document/d/…\"}"
    }
  ]
}
```

---

## 8. Security & Secrets Architecture

```mermaid
flowchart TB
  subgraph Env["Environment (never in source)"]
    E1["EMAIL_API_KEY"]
    E2["GOOGLE_APPLICATION_CREDENTIALS"]
    E3["MCP_AUTH_TOKEN"]
    E4["Optional SMTP / OAuth client vars"]
  end

  subgraph Server["MCP Server"]
    LOADER["Config Loader"]
    BEARER["HTTP Bearer Guard"]
    TOOLS["Tool Adapters"]
  end

  E1 --> LOADER
  E2 --> LOADER
  E4 --> LOADER
  E3 --> BEARER
  LOADER --> TOOLS
  BEARER -->|"Streamable HTTP only"| TOOLS
```

### Rules

1. **No hardcoded secrets** — API keys, service-account paths, and MCP bearer tokens live only in env / secret stores.
2. **HTTP gate** — When `--transport http`, require `Authorization: Bearer <MCP_AUTH_TOKEN>`; reject with **HTTP 401** if missing/invalid.
3. **stdio trust model** — Local subprocess; credentials passed via client config `env` block (IDE mcpServers).
4. **Least privilege** — Google credentials limited to Docs scope; email credentials limited to send capability.
5. **Error hygiene** — Tool errors must not leak raw credential material in responses or logs.

### Example client env (stdio / IDE)

```json
{
  "mcpServers": {
    "workspace-actions": {
      "command": "<runtime-command>",
      "args": ["<path-to-server-entrypoint>"],
      "env": {
        "EMAIL_API_KEY": "your-email-api-key",
        "GOOGLE_APPLICATION_CREDENTIALS": "/absolute/path/to/credentials.json"
      }
    }
  }
}
```

---

## 9. Multi-Agent Integration Patterns

```mermaid
flowchart TB
  subgraph Local["Local / Desktop"]
    CURSOR["Cursor / Claude Desktop"] -->|"stdio + env"| S1["MCP Server instance"]
    PY["Python ClientSession"] -->|"spawn + stdio"| S1b["MCP Server instance"]
    TS["TypeScript MCP Client"] -->|"spawn + stdio"| S1c["MCP Server instance"]
  end

  subgraph Remote["Remote / Decoupled"]
    LG["LangGraph / CrewAI / cloud agent"] -->|"HTTP /mcp + Bearer"| S2["Shared MCP Server<br/>--transport http --port 8000"]
  end
```

| Pattern | Transport | How tools are called |
|---------|-----------|----------------------|
| Off-the-shelf IDE | `stdio` | IDE config → subprocess → `tools/list` / `tools/call` |
| Local custom agent | `stdio` | SDK spawns server; `list_tools()` / `call_tool()` |
| Remote custom agent | Streamable HTTP | Connect to `http://<host>:<port>/mcp` with Bearer token |

Tool semantics and schemas are **identical** across patterns (acceptance criterion).

---

## 10. Resilience & Error Model

```mermaid
flowchart LR
  FAIL["Failure source"] --> MAP["Error Mapper"]
  MAP --> MCP["MCP CallToolResult<br/>isError: true"]
  MAP --> HTTP["HTTP 401<br/>unauthorized Bearer"]
  MAP --> ALIVE["Server process continues"]
```

| Failure class | Example | Client-visible outcome |
|---------------|---------|------------------------|
| Validation | Bad email, missing `document_id` | `isError: true` + message |
| Auth (provider) | Expired Google token | `isError: true` + message |
| Auth (MCP HTTP) | Missing/invalid Bearer | HTTP **401** |
| Upstream network | Timeout to Gmail/Docs | `isError: true` + message |
| Not found | Invalid `document_id` | `isError: true` + message |

**Invariant:** No uncaught exception may terminate the server process for a single bad tool call.

---

## 11. Runtime Deployment Views

### 11.1 Local IDE (stdio)

```
┌──────────────┐     spawn      ┌─────────────────────┐
│ Cursor / IDE │ ─────────────► │ MCP Server (stdio)  │
│ mcpServers   │ ◄── JSON-RPC ─ │ + Email + Docs APIs  │
└──────────────┘                └─────────────────────┘
```

### 11.2 HTTP multi-agent

```
┌────────────┐                 ┌──────────────────────────┐
│ Agent A    │──┐              │ MCP Server (HTTP :8000)  │
├────────────┤  ├── /mcp ────► │ Bearer auth              │
│ Agent B    │──┘   Bearer     │ Shared tool registry     │
└────────────┘                 └──────────────────────────┘
```

---

## 12. Suggested Module Layout

Implementation language may be TypeScript or Python; structure maps the same way:

```
src/
  index / main          # CLI bootstrap, transport selection
  transport/
    stdio.ts|py         # stdout protocol, stderr logging
    http.ts|py          # Streamable HTTP /mcp + Bearer guard
  mcp/
    server.ts|py        # initialize, tools/list, tools/call
    schemas.ts|py       # send_email, append_to_google_doc schemas
  tools/
    send_email.ts|py
    append_to_google_doc.ts|py
  adapters/
    email/              # Gmail | Resend | SMTP implementations
    google_docs/        # Docs API client + append logic
  config/
    env.ts|py           # typed env loading
  errors/
    map.ts|py           # → CallToolResult / HTTP status
```

---

## 13. Configuration Reference

| Variable | Used by | Purpose |
|----------|---------|---------|
| `EMAIL_API_KEY` | Email adapter | Provider API key (e.g. Resend) or related secret |
| `GOOGLE_APPLICATION_CREDENTIALS` | Docs adapter | Path to service-account / credentials JSON |
| `MCP_AUTH_TOKEN` | HTTP transport | Bearer token for `/mcp` |
| *(optional)* SMTP / OAuth client IDs | Adapters | Alternate email or user OAuth flows |

**CLI flags**

| Flag | Default | Meaning |
|------|---------|---------|
| `--transport stdio\|http` | `stdio` | Binding mode |
| `--port <n>` | e.g. `8000` | HTTP listen port (HTTP mode only) |

---

## 14. Acceptance Mapping

| Acceptance criterion | Architectural guarantee |
|----------------------|-------------------------|
| Multi-client tool discovery | Single tool registry; schemas independent of transport/client |
| Dual-transport verification | Shared core behind `stdio` and HTTP adapters |
| Email execution | `send_email` → EmailAdapter → structured success |
| Google Docs execution | Append-only insert at end index; never overwrite body |
| Graceful errors | Error Mapper; process survival; `isError` / HTTP 401 |

---

## 15. Out of Scope (Architectural Boundaries)

The following are explicitly **not** part of this server:

- Custom frontend UI or admin dashboard
- Full inbox sync, email threading, or reply management
- Complex Google Docs rich formatting (tables, charts, embeds)

The architecture stops at: **discover tools → validate → authenticate → perform one side effect → return structured MCP result**.

---

## 16. Summary Flow (Single Page)

```mermaid
flowchart TB
  A["Any MCP Agent"] --> B{"Transport?"}
  B -->|stdio| C["Subprocess JSON-RPC"]
  B -->|HTTP| D["/mcp + Bearer"]
  C --> E["MCP Core"]
  D --> E
  E --> F{"Tool?"}
  F -->|send_email| G["Validate → Email Provider → messageId"]
  F -->|append_to_google_doc| H["Validate → Google Auth → append at end → title/url"]
  G --> I["CallToolResult"]
  H --> I
  I --> A
```

This is the complete control and data path for the Universal Google Workspace Integration MCP Server as specified in `mcp_server_problem_statement.md`.
