/**
 * Maps any failure into a compliant MCP CallToolResult with isError: true.
 * Never rethrows into the transport layer for tool failures.
 */

export type ToolResult = {
  content: Array<{ type: "text"; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
};

export function successResult(payload: Record<string, unknown>): ToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

export function errorResult(error: unknown): ToolResult {
  const message = sanitizeErrorMessage(error);
  const payload = { error: message };
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
    isError: true,
  };
}

export function sanitizeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return stripSecrets(error.message);
  }
  if (typeof error === "string") {
    return stripSecrets(error);
  }
  try {
    return stripSecrets(JSON.stringify(error));
  } catch {
    return "Unknown error";
  }
}

/** Avoid leaking credential material in tool responses. */
function stripSecrets(message: string): string {
  return message
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/api[_-]?key["\s:=]+[^\s"',}]+/gi, "api_key=[REDACTED]")
    .replace(/password["\s:=]+[^\s"',}]+/gi, "password=[REDACTED]");
}

export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}
