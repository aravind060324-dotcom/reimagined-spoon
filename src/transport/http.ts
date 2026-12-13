import { randomUUID } from "node:crypto";
import { createMcpExpressApp } from "@modelcontextprotocol/sdk/server/express.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { Request, Response, NextFunction } from "express";
import type { AppConfig } from "../config/env.js";
import { createWorkspaceMcpServer } from "../mcp/server.js";
import { logError, logInfo } from "../util/log.js";

type SessionTransport = StreamableHTTPServerTransport;

/**
 * Streamable HTTP transport with Bearer token gate on /mcp.
 */
export async function startHttpTransport(
  config: AppConfig,
  options: { host: string; port: number },
): Promise<void> {
  if (!config.mcpAuthToken) {
    throw new Error(
      "MCP_AUTH_TOKEN is required when running with --transport http",
    );
  }

  const app = createMcpExpressApp({ host: options.host });
  const transports: Record<string, SessionTransport> = {};

  app.use("/mcp", bearerAuth(config.mcpAuthToken));

  app.post("/mcp", async (req: Request, res: Response) => {
    try {
      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      let transport: SessionTransport;

      if (sessionId && transports[sessionId]) {
        transport = transports[sessionId];
      } else if (!sessionId && isInitializeRequest(req.body)) {
        transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (id) => {
            transports[id] = transport;
            logInfo(`HTTP session initialized: ${id}`);
          },
        });

        transport.onclose = () => {
          if (transport.sessionId) {
            delete transports[transport.sessionId];
            logInfo(`HTTP session closed: ${transport.sessionId}`);
          }
        };

        const server = createWorkspaceMcpServer(config);
        await server.connect(transport);
      } else {
        res.status(400).json({
          jsonrpc: "2.0",
          error: {
            code: -32000,
            message: "Bad Request: No valid session ID provided",
          },
          id: null,
        });
        return;
      }

      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      logError("HTTP /mcp POST failed", error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        });
      }
    }
  });

  const handleSessionRequest = async (req: Request, res: Response) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    if (!sessionId || !transports[sessionId]) {
      res.status(400).send("Invalid or missing session ID");
      return;
    }
    await transports[sessionId].handleRequest(req, res);
  };

  app.get("/mcp", handleSessionRequest);
  app.delete("/mcp", handleSessionRequest);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", transport: "http" });
  });

  await new Promise<void>((resolve) => {
    app.listen(options.port, options.host, () => {
      logInfo(
        `MCP Streamable HTTP listening on http://${options.host}:${options.port}/mcp`,
      );
      resolve();
    });
  });
}

function bearerAuth(expectedToken: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith("Bearer ")) {
      res.status(401).json({
        error: "unauthorized",
        message: "Missing Authorization: Bearer <token>",
      });
      return;
    }

    const token = header.slice("Bearer ".length).trim();
    if (token !== expectedToken) {
      res.status(401).json({
        error: "unauthorized",
        message: "Invalid bearer token",
      });
      return;
    }

    next();
  };
}
