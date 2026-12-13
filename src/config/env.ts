import { z } from "zod";

const emailProviderSchema = z.enum(["resend", "smtp", "gmail"]).default("resend");

/**
 * Typed environment loader. Secrets stay in env; nothing is hardcoded.
 * Validation is deferred per-adapter so the server can start even if
 * only one tool's credentials are configured.
 */
export type AppConfig = {
  emailProvider: z.infer<typeof emailProviderSchema>;
  emailFrom: string | undefined;
  emailApiKey: string | undefined;
  smtp: {
    host: string | undefined;
    port: number;
    secure: boolean;
    user: string | undefined;
    pass: string | undefined;
  };
  gmailUser: string | undefined;
  /** OAuth Desktop client JSON (credentials.json). */
  googleCredentialsPath: string | undefined;
  /** Persisted OAuth tokens (token.json). */
  googleTokenPath: string | undefined;
  /** Legacy service-account key path (optional fallback). */
  googleApplicationCredentials: string | undefined;
  googleDocsSubject: string | undefined;
  mcpAuthToken: string | undefined;
  mcpHost: string;
  mcpPort: number;
};

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const providerRaw = env.EMAIL_PROVIDER?.trim().toLowerCase();
  const emailProvider = emailProviderSchema.parse(
    providerRaw && providerRaw.length > 0 ? providerRaw : "resend",
  );

  return {
    emailProvider,
    emailFrom: env.EMAIL_FROM?.trim() || undefined,
    emailApiKey: env.EMAIL_API_KEY?.trim() || undefined,
    smtp: {
      host: env.SMTP_HOST?.trim() || undefined,
      port: Number(env.SMTP_PORT || "587"),
      secure: parseBool(env.SMTP_SECURE, false),
      user: env.SMTP_USER?.trim() || undefined,
      pass: env.SMTP_PASS?.trim() || undefined,
    },
    gmailUser: env.GMAIL_USER?.trim() || undefined,
    googleCredentialsPath: env.GOOGLE_CREDENTIALS_PATH?.trim() || undefined,
    googleTokenPath: env.GOOGLE_TOKEN_PATH?.trim() || undefined,
    googleApplicationCredentials:
      env.GOOGLE_APPLICATION_CREDENTIALS?.trim() || undefined,
    googleDocsSubject: env.GOOGLE_DOCS_SUBJECT?.trim() || undefined,
    mcpAuthToken: env.MCP_AUTH_TOKEN?.trim() || undefined,
    mcpHost: env.MCP_HOST?.trim() || "127.0.0.1",
    mcpPort: Number(env.MCP_PORT || "8000"),
  };
}

export type CliArgs = {
  transport: "stdio" | "http";
  port: number;
  host: string;
};

export function parseCliArgs(
  argv: string[],
  config: AppConfig,
): CliArgs {
  let transport: "stdio" | "http" = "stdio";
  let port = config.mcpPort;
  let host = config.mcpHost;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--transport" && argv[i + 1]) {
      const value = argv[++i].toLowerCase();
      if (value !== "stdio" && value !== "http") {
        throw new Error(`Invalid --transport "${value}". Use stdio or http.`);
      }
      transport = value;
    } else if (arg === "--port" && argv[i + 1]) {
      port = Number(argv[++i]);
      if (!Number.isFinite(port) || port <= 0) {
        throw new Error(`Invalid --port "${argv[i]}".`);
      }
    } else if (arg === "--host" && argv[i + 1]) {
      host = argv[++i];
    } else if (arg === "--help" || arg === "-h") {
      // Handled by caller via thrown help sentinel if needed
    }
  }

  return { transport, port, host };
}
