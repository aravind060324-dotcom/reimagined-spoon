import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { AppConfig } from "../config/env.js";
import { createWorkspaceMcpServer } from "../mcp/server.js";
import { logInfo } from "../util/log.js";

export async function startStdioTransport(config: AppConfig): Promise<void> {
  const server = createWorkspaceMcpServer(config);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logInfo("MCP server ready on stdio (stdout reserved for JSON-RPC)");
}
