import type { AppConfig } from "../config/env.js";
import { getGoogleDocsAdapter } from "../adapters/google_docs/index.js";
import { errorResult, successResult, type ToolResult } from "../errors/map.js";
import {
  appendToGoogleDocInputSchema,
  type AppendToGoogleDocInput,
} from "../mcp/schemas.js";
import { logError, logInfo } from "../util/log.js";

export async function handleAppendToGoogleDoc(
  rawArgs: unknown,
  config: AppConfig,
): Promise<ToolResult> {
  try {
    const args: AppendToGoogleDocInput =
      appendToGoogleDocInputSchema.parse(rawArgs);

    logInfo(`append_to_google_doc → ${args.document_id}`);

    const adapter = await getGoogleDocsAdapter(config);
    const result = await adapter.append({
      documentId: args.document_id,
      content: args.content,
      addTimestamp: args.add_timestamp ?? false,
    });

    return successResult({
      title: result.title,
      url: result.url,
      documentId: result.documentId,
    });
  } catch (error) {
    logError("append_to_google_doc failed", error);
    return errorResult(error);
  }
}
