#!/usr/bin/env node
import { loadConfig, parseCliArgs } from "./config/env.js";
import { startHttpTransport } from "./transport/http.js";
import { startStdioTransport } from "./transport/stdio.js";
import { logError, logInfo } from "./util/log.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const args = parseCliArgs(process.argv.slice(2), config);

  logInfo(
    `Starting workspace-actions MCP (transport=${args.transport})`,
  );

  if (args.transport === "http") {
    await startHttpTransport(config, {
      host: args.host,
      port: args.port,
    });
  } else {
    await startStdioTransport(config);
  }
}

main().catch((error) => {
  logError("Fatal startup error", error);
  process.exit(1);
});
