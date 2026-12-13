import type { AppConfig } from "../../config/env.js";
import { ToolError } from "../../errors/map.js";
import { GmailEmailAdapter } from "./gmail.js";
import { ResendEmailAdapter } from "./resend.js";
import { SmtpEmailAdapter } from "./smtp.js";
import type { EmailAdapter } from "./types.js";

export type { EmailAdapter, SendEmailRequest, SendEmailResponse } from "./types.js";

let cached: EmailAdapter | undefined;

export async function getEmailAdapter(
  config: AppConfig,
): Promise<EmailAdapter> {
  if (cached) return cached;

  switch (config.emailProvider) {
    case "resend":
      cached = ResendEmailAdapter.fromConfig(config);
      break;
    case "smtp":
      cached = SmtpEmailAdapter.fromConfig(config);
      break;
    case "gmail":
      cached = await GmailEmailAdapter.fromConfig(config);
      break;
    default:
      throw new ToolError(`Unsupported EMAIL_PROVIDER: ${config.emailProvider}`);
  }

  return cached;
}

export function requireEmailFrom(config: AppConfig): string {
  if (!config.emailFrom) {
    throw new ToolError(
      "EMAIL_FROM is required to send email (e.g. noreply@yourdomain.com)",
    );
  }
  return config.emailFrom;
}
