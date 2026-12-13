import { createServer } from "node:http";
import { readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { google } from "googleapis";
import type { OAuth2Client } from "google-auth-library";
import type { AppConfig } from "../config/env.js";
import { ToolError } from "../errors/map.js";
import { logInfo } from "../util/log.js";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/documents",
  "https://www.googleapis.com/auth/gmail.send",
] as const;

type InstalledCredentials = {
  installed?: {
    client_id: string;
    client_secret: string;
    redirect_uris?: string[];
  };
  web?: {
    client_id: string;
    client_secret: string;
    redirect_uris?: string[];
  };
};

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

export function resolveCredentialsPath(config?: AppConfig): string {
  return (
    config?.googleCredentialsPath ||
    path.join(projectRoot, "credentials.json")
  );
}

export function resolveTokenPath(config?: AppConfig): string {
  return config?.googleTokenPath || path.join(projectRoot, "token.json");
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function loadOAuthClientConfig(
  credentialsPath: string,
): Promise<{
  clientId: string;
  clientSecret: string;
  redirectUris: string[];
}> {
  if (!(await fileExists(credentialsPath))) {
    throw new ToolError(
      `Google OAuth credentials not found at ${credentialsPath}. Place your Desktop client credentials.json there.`,
    );
  }

  const raw = JSON.parse(
    await readFile(credentialsPath, "utf8"),
  ) as InstalledCredentials;
  const block = raw.installed ?? raw.web;
  if (!block?.client_id || !block?.client_secret) {
    throw new ToolError(
      "credentials.json must contain an installed or web OAuth client (client_id + client_secret).",
    );
  }

  return {
    clientId: block.client_id,
    clientSecret: block.client_secret,
    redirectUris: block.redirect_uris?.length
      ? block.redirect_uris
      : ["http://localhost"],
  };
}

function createOAuth2Client(
  clientId: string,
  clientSecret: string,
  redirectUri: string,
): OAuth2Client {
  return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

/**
 * Load a usable OAuth2 client from credentials.json + token.json.
 * Does not open a browser — run `npm run auth:google` first if token is missing.
 */
export async function getAuthorizedOAuthClient(
  config: AppConfig,
): Promise<OAuth2Client> {
  const credentialsPath = resolveCredentialsPath(config);
  const tokenPath = resolveTokenPath(config);
  const { clientId, clientSecret, redirectUris } =
    await loadOAuthClientConfig(credentialsPath);

  const client = createOAuth2Client(
    clientId,
    clientSecret,
    redirectUris[0] ?? "http://localhost",
  );

  if (!(await fileExists(tokenPath))) {
    throw new ToolError(
      `Google token.json not found at ${tokenPath}. Run: npm run auth:google`,
    );
  }

  const token = JSON.parse(await readFile(tokenPath, "utf8")) as Record<
    string,
    unknown
  >;
  client.setCredentials(token);

  client.on("tokens", async (tokens) => {
    try {
      const merged = { ...token, ...tokens };
      await writeFile(tokenPath, JSON.stringify(merged, null, 2), "utf8");
      logInfo(`Refreshed Google OAuth token written to ${tokenPath}`);
    } catch {
      // Non-fatal: refreshed tokens still work in-memory for this process
    }
  });

  return client;
}

/**
 * Interactive browser OAuth flow. Writes token.json and returns the client.
 */
export async function authorizeInteractive(options?: {
  credentialsPath?: string;
  tokenPath?: string;
  scopes?: string[];
  listenPort?: number;
}): Promise<OAuth2Client> {
  const credentialsPath =
    options?.credentialsPath ?? resolveCredentialsPath();
  const tokenPath = options?.tokenPath ?? resolveTokenPath();
  const scopes = options?.scopes ?? [...GOOGLE_SCOPES];
  const listenPort = options?.listenPort ?? 53682;

  const { clientId, clientSecret } =
    await loadOAuthClientConfig(credentialsPath);

  // Desktop clients accept loopback redirects on any port.
  const redirectUri = `http://localhost:${listenPort}/oauth2callback`;
  const client = createOAuth2Client(clientId, clientSecret, redirectUri);

  const authUrl = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: scopes,
  });

  const code = await waitForAuthorizationCode(authUrl, listenPort);
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  await writeFile(tokenPath, JSON.stringify(tokens, null, 2), "utf8");
  logInfo(`Saved Google OAuth token to ${tokenPath}`);
  return client;
}

async function waitForAuthorizationCode(
  authUrl: string,
  port: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      try {
        const url = new URL(req.url || "/", `http://localhost:${port}`);
        if (url.pathname !== "/oauth2callback") {
          res.writeHead(404);
          res.end("Not found");
          return;
        }

        const err = url.searchParams.get("error");
        if (err) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end(`<h1>Authorization failed</h1><p>${err}</p>`);
          server.close();
          reject(new Error(`OAuth error: ${err}`));
          return;
        }

        const code = url.searchParams.get("code");
        if (!code) {
          res.writeHead(400, { "Content-Type": "text/html; charset=utf-8" });
          res.end("<h1>Missing code</h1>");
          return;
        }

        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(
          "<h1>Authorization successful</h1><p>You can close this tab and return to the terminal.</p>",
        );
        server.close();
        resolve(code);
      } catch (error) {
        server.close();
        reject(error);
      }
    });

    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => {
      logInfo(`Open this URL in your browser to authorize Google access:`);
      logInfo(authUrl);
      void openBrowser(authUrl);
    });
  });
}

async function openBrowser(url: string): Promise<void> {
  const { exec } = await import("node:child_process");
  const platform = process.platform;
  const command =
    platform === "win32"
      ? `start "" "${url}"`
      : platform === "darwin"
        ? `open "${url}"`
        : `xdg-open "${url}"`;

  exec(command, (error) => {
    if (error) {
      logInfo("Could not open browser automatically — paste the URL above.");
    }
  });
}
