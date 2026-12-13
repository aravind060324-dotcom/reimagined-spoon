import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AppConfig } from "../config/env.js";
import { handleAppendToGoogleDoc } from "../tools/append_to_google_doc.js";
import { handleSendEmail } from "../tools/send_email.js";
import {
  appendToGoogleDocToolFields,
  sendEmailToolFields,
} from "./schemas.js";

export const SERVER_NAME = "workspace-actions";
export const SERVER_VERSION = "1.0.0";

/**
 * Builds a fresh McpServer with both tools registered.
 * Shared by stdio and Streamable HTTP transports.
 */
export function createWorkspaceMcpServer(config: AppConfig): McpServer {
  const server = new McpServer({
    name: SERVER_NAME,
    version: SERVER_VERSION,
  });

  server.registerTool(
    "send_email",
    {
      title: "Send Email",
      description:
        "Sends an email message to one or more recipients via the configured email provider (Resend, SMTP, or Gmail API).",
      inputSchema: sendEmailToolFields,
    },
    async (args) => handleSendEmail(args, config),
  );

  server.registerTool(
    "append_to_google_doc",
    {
      title: "Append to Google Doc",
      description:
        "Appends text content to the end of a specified Google Document using the Google Docs API. Does not overwrite existing content.",
      inputSchema: appendToGoogleDocToolFields,
    },
    async (args) => handleAppendToGoogleDoc(args, config),
  );

  return server;
}
