import { google } from "googleapis";
import type { AppConfig } from "../../config/env.js";
import { getAuthorizedOAuthClient } from "../../auth/google.js";
import { ToolError } from "../../errors/map.js";
import type {
  EmailAdapter,
  SendEmailRequest,
  SendEmailResponse,
} from "./types.js";

/**
 * Sends mail via the Gmail API using the same OAuth user token
 * (credentials.json + token.json from `npm run auth:google`).
 */
export class GmailEmailAdapter implements EmailAdapter {
  readonly name = "gmail";

  constructor(
    private readonly gmail: ReturnType<typeof google.gmail>,
    private readonly userId: string,
  ) {}

  static async fromConfig(config: AppConfig): Promise<GmailEmailAdapter> {
    try {
      const auth = await getAuthorizedOAuthClient(config);
      const gmail = google.gmail({ version: "v1", auth });
      return new GmailEmailAdapter(gmail, "me");
    } catch (error) {
      if (error instanceof ToolError) throw error;
      const message =
        error instanceof Error ? error.message : "Gmail auth failed";
      throw new ToolError(
        `Failed to authenticate with Gmail API. Run npm run auth:google. Detail: ${message}`,
      );
    }
  }

  async send(request: SendEmailRequest): Promise<SendEmailResponse> {
    const raw = buildRawMime(request);
    try {
      const result = await this.gmail.users.messages.send({
        userId: this.userId,
        requestBody: { raw },
      });

      const messageId = result.data.id;
      if (!messageId) {
        throw new ToolError("Gmail API returned no message id");
      }

      return {
        messageId,
        status: "sent",
        provider: this.name,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Gmail send failed";
      throw new ToolError(`Gmail API error: ${message}`);
    }
  }
}

function buildRawMime(request: SendEmailRequest): string {
  const isHtml = /<\/?[a-z][\s\S]*>/i.test(request.body);
  const lines = [
    `From: ${request.from}`,
    `To: ${request.to.join(", ")}`,
    ...(request.cc?.length ? [`Cc: ${request.cc.join(", ")}`] : []),
    `Subject: ${encodeSubject(request.subject)}`,
    "MIME-Version: 1.0",
    isHtml
      ? "Content-Type: text/html; charset=UTF-8"
      : "Content-Type: text/plain; charset=UTF-8",
    "",
    request.body,
  ];

  return Buffer.from(lines.join("\r\n"))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function encodeSubject(subject: string): string {
  if (/^[\x20-\x7E]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`;
}
