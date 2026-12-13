# Problem Statement: Universal Google Workspace Integration MCP Server

## 1. Overview

Modern AI-assisted development and automation workflows require seamless, standardized integration between AI agents and external communication or documentation platforms. Rather than building bespoke, tightly coupled API integrations for every individual AI tool, the **Model Context Protocol (MCP)** provides an open standard for connecting any AI agent to external tools and data sources.

The objective of this project is to design and implement a **universal, client-agnostic MCP Server** that exposes standardized, secure tools allowing **any MCP-compatible AI agent**—including commercial IDE agents (such as Cursor, Claude Desktop, Windsurf) as well as **custom-built AI agents** (using LangChain, LlamaIndex, OpenAI/Anthropic SDKs, or custom MCP clients)—to programmatically:

1. **Send an email** to specified recipients.
2. **Append structured or plain-text data** to an existing Google Document.

## 2. Objectives & Scope

### Primary Objectives

* **Universal Client Compatibility:** Adhere strictly to the open Model Context Protocol specification so any standard MCP client or custom agent can discover, inspect, and invoke tools without custom adapters.
* **Dual-Transport Support:**
  * **`stdio` Transport:** For local execution by desktop/IDE agents and local custom agent subprocesses.
  * **`Streamable HTTP` Transport:** For remote, networked, or multi-agent access over HTTP/SSE, enabling custom cloud-hosted or decoupled agents to connect via a standard URL endpoint.
* **Self-Describing Tool Schemas:** Implement strict JSON Schema / Zod / Pydantic input validation with rich descriptions so any underlying LLM can reliably infer how and when to call each tool.
* **Secure Authentication:** Handle third-party credentials (Google OAuth 2.0 / Service Account, Email API keys) and optional MCP endpoint bearer tokens via environment variables without hardcoding secrets.

### Out of Scope

* Building a custom frontend UI or web dashboard.
* Managing full inbox synchronization, email threading, or complex Google Docs rich-text formatting (e.g., custom tables, embedded charts).

## 3. Functional Requirements

The MCP server must register and expose the following two tools via standard MCP `tools/list` and `tools/call` primitives:

### Tool 1: `send_email`

* **Description:** Sends an email message to one or more recipients via a configured email provider (e.g., Gmail API, Resend, or SMTP).
* **Input Schema:**
  * `to` (`string` or `string[]`, required): Recipient email address(es). Must validate standard email format.
  * `subject` (`string`, required): The subject line of the email.
  * `body` (`string`, required): The main content of the email (plain text or basic HTML).
  * `cc` (`string[]`, optional): Carbon copy recipient email addresses.
* **Expected Behavior:**
  * Authenticates with the chosen email service.
  * Dispatches the email and returns a standardized MCP `CallToolResult` containing the message ID and delivery status.

### Tool 2: `append_to_google_doc`

* **Description:** Appends text content to the end of a specified Google Document using the Google Docs API.
* **Input Schema:**
  * `document_id` (`string`, required): The unique identifier of the target Google Doc (extracted from the document URL).
  * `content` (`string`, required): The text block to append to the document.
  * `add_timestamp` (`boolean`, optional, default: `false`): If `true`, prepends an ISO-8601 timestamp header before the appended content.
* **Expected Behavior:**
  * Authenticates via Google OAuth 2.0 or a Google Cloud Service Account with `https://www.googleapis.com/auth/documents` scope.
  * Fetches the current document end index and inserts the new content cleanly on a new line.
  * Returns a standardized MCP `CallToolResult` with the updated document title and link.

## 4. Non-Functional Requirements

* **Transport Flexibility (`stdio` & `Streamable HTTP`):**
  * Default to `stdio` when launched as a local subprocess by an IDE or custom Python/Node agent script.
  * Support an HTTP mode (e.g., `--transport http --port 8000`) exposing an `/mcp` endpoint so remote or web-based custom agents can connect over HTTP.
* **Protocol Integrity (`stdio`):** Diagnostic logs must be written strictly to `stderr`. `stdout` must remain completely reserved for JSON-RPC 2.0 protocol frames.
* **Security & Secrets Management:**
  * Third-party API keys and Google credentials must be loaded via environment variables.
  * When running over `Streamable HTTP`, support Bearer Token authentication (`Authorization: Bearer <MCP_AUTH_TOKEN>`) to prevent unauthorized agents from invoking tools.
* **Resilience:** Network failures, expired tokens, or invalid `document_id` inputs must be caught gracefully and returned as structured MCP tool error responses (`isError: true`) rather than crashing the server process.

## 5. Configuration & Multi-Agent Integration

The deliverables must include connection examples for both off-the-shelf clients and custom agents:

### A. Off-the-Shelf Agent Configuration (e.g., Cursor / Claude Desktop via `stdio`)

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

### B. Custom Agent Integration (via `stdio` Subprocess or `Streamable HTTP`)

* **Local Custom Agent (`stdio`):** A custom agent built with the official MCP Client SDK (`ClientSession` in Python or `Client` in TypeScript) can spawn the server process directly and call `list_tools()` / `call_tool()`.
* **Remote Custom Agent (`Streamable HTTP`):** A custom agent running in a separate container, service, or framework (e.g., LangGraph, CrewAI, custom LLM loop) can connect to `http://<host>:<port>/mcp` using standard MCP HTTP transport headers.

## 6. Acceptance Criteria

1. **Multi-Client Tool Discovery:** Both an IDE client (Cursor) and a standalone custom MCP client script can connect to the server, execute `tools/list`, and retrieve identical JSON schemas for `send_email` and `append_to_google_doc`.
2. **Dual-Transport Verification:** The server operates identically whether invoked locally over `stdio` or remotely over `Streamable HTTP`.
3. **Email Execution:** Triggering `send_email` from either Cursor or a custom AI agent dispatches the email and returns a structured delivery confirmation.
4. **Google Docs Execution:** Triggering `append_to_google_doc` from any connected agent appends text cleanly to the target Google Doc without overwriting existing content.
5. **Graceful Error Handling:** Invalid parameters, unauthorized HTTP requests, or upstream API errors return compliant MCP error payloads (`isError: true` or HTTP `401`) without terminating the server.