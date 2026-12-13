import type { AppConfig } from "../config/env.js";
import {
  getEmailAdapter,
  requireEmailFrom,
} from "../adapters/email/index.js";
import { errorResult, successResult, type ToolResult } from "../errors/map.js";
import {
  sendEmailInputSchema,
  type SendEmailInput,
} from "../mcp/schemas.js";
import { logError, logInfo } from "../util/log.js";

export async function handleSendEmail(
  rawArgs: unknown,
  config: AppConfig,
): Promise<ToolResult> {
  try {
    const args: SendEmailInput = sendEmailInputSchema.parse(rawArgs);
    const from = requireEmailFrom(config);
    const adapter = await getEmailAdapter(config);

    logInfo(`send_email via ${adapter.name} → ${args.to.join(", ")}`);

    const result = await adapter.send({
      to: args.to,
      subject: args.subject,
      body: args.body,
      cc: args.cc,
      from,
    });

    return successResult({
      messageId: result.messageId,
      status: result.status,
      provider: result.provider,
      to: args.to,
      subject: args.subject,
    });
  } catch (error) {
    logError("send_email failed", error);
    return errorResult(error);
  }
}
