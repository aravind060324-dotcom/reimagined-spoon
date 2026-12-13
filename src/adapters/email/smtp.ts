import nodemailer from "nodemailer";
import type { AppConfig } from "../../config/env.js";
import { ToolError } from "../../errors/map.js";
import type {
  EmailAdapter,
  SendEmailRequest,
  SendEmailResponse,
} from "./types.js";

export class SmtpEmailAdapter implements EmailAdapter {
  readonly name = "smtp";

  constructor(
    private readonly transporter: nodemailer.Transporter,
  ) {}

  static fromConfig(config: AppConfig): SmtpEmailAdapter {
    if (!config.smtp.host) {
      throw new ToolError("SMTP_HOST is required when EMAIL_PROVIDER=smtp");
    }

    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth:
        config.smtp.user && config.smtp.pass
          ? { user: config.smtp.user, pass: config.smtp.pass }
          : undefined,
    });

    return new SmtpEmailAdapter(transporter);
  }

  async send(request: SendEmailRequest): Promise<SendEmailResponse> {
    try {
      const info = await this.transporter.sendMail({
        from: request.from,
        to: request.to.join(", "),
        cc: request.cc?.join(", "),
        subject: request.subject,
        text: looksLikeHtml(request.body) ? undefined : request.body,
        html: looksLikeHtml(request.body) ? request.body : undefined,
      });

      return {
        messageId: info.messageId || `smtp-${Date.now()}`,
        status: "sent",
        provider: this.name,
      };
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "SMTP send failed";
      throw new ToolError(`SMTP error: ${message}`);
    }
  }
}

function looksLikeHtml(body: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(body);
}
