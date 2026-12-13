import type { AppConfig } from "../../config/env.js";
import { ToolError } from "../../errors/map.js";
import type {
  EmailAdapter,
  SendEmailRequest,
  SendEmailResponse,
} from "./types.js";

export class ResendEmailAdapter implements EmailAdapter {
  readonly name = "resend";

  constructor(
    private readonly apiKey: string,
  ) {}

  static fromConfig(config: AppConfig): ResendEmailAdapter {
    if (!config.emailApiKey) {
      throw new ToolError(
        "EMAIL_API_KEY is required when EMAIL_PROVIDER=resend",
      );
    }
    return new ResendEmailAdapter(config.emailApiKey);
  }

  async send(request: SendEmailRequest): Promise<SendEmailResponse> {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: request.from,
        to: request.to,
        cc: request.cc,
        subject: request.subject,
        html: looksLikeHtml(request.body)
          ? request.body
          : undefined,
        text: looksLikeHtml(request.body) ? undefined : request.body,
      }),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      name?: string;
    };

    if (!response.ok) {
      throw new ToolError(
        `Resend API error (${response.status}): ${payload.message || payload.name || response.statusText}`,
      );
    }

    if (!payload.id) {
      throw new ToolError("Resend API returned no message id");
    }

    return {
      messageId: payload.id,
      status: "sent",
      provider: this.name,
    };
  }
}

function looksLikeHtml(body: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(body);
}
