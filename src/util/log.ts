/**
 * Protocol integrity: diagnostic logs must never touch stdout under stdio.
 * Always write to stderr.
 */

export function logInfo(message: string): void {
  process.stderr.write(`[workspace-actions] ${message}\n`);
}

export function logError(message: string, error?: unknown): void {
  const detail =
    error instanceof Error
      ? error.message
      : error !== undefined
        ? String(error)
        : "";
  process.stderr.write(
    `[workspace-actions:error] ${message}${detail ? `: ${detail}` : ""}\n`,
  );
}
