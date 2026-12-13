/**
 * Minimal custom MCP client over stdio.
 * Usage: npx tsx examples/stdio-client.ts
 *
 * Requires EMAIL_* / GOOGLE_* env vars for live tool calls.
 * Without them, tools/list still succeeds.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.resolve(__dirname, "../src/index.ts");

async function main(): Promise<void> {
  const transport = new StdioClientTransport({
    command: "npx",
    args: ["tsx", serverEntry],
    env: process.env as Record<string, string>,
  });

  const client = new Client({ name: "stdio-example", version: "1.0.0" });
  await client.connect(transport);

  const tools = await client.listTools();
  console.log("tools/list:");
  console.log(JSON.stringify(tools.tools, null, 2));

  if (process.env.DEMO_SEND_EMAIL === "1") {
    const result = await client.callTool({
      name: "send_email",
      arguments: {
        to: process.env.DEMO_EMAIL_TO || "you@example.com",
        subject: "MCP workspace-actions demo",
        body: "Hello from the Universal Workspace MCP Server.",
      },
    });
    console.log("send_email:", JSON.stringify(result, null, 2));
  }

  if (process.env.DEMO_APPEND_DOC === "1" && process.env.DEMO_DOCUMENT_ID) {
    const result = await client.callTool({
      name: "append_to_google_doc",
      arguments: {
        document_id: process.env.DEMO_DOCUMENT_ID,
        content: "Appended via MCP stdio client demo.",
        add_timestamp: true,
      },
    });
    console.log("append_to_google_doc:", JSON.stringify(result, null, 2));
  }

  await client.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
