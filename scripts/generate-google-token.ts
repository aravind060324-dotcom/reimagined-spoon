/**
 * One-time interactive OAuth:
 *   npm run auth:google
 *
 * Opens a browser, then writes token.json next to credentials.json.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  authorizeInteractive,
  GOOGLE_SCOPES,
  resolveCredentialsPath,
  resolveTokenPath,
} from "../src/auth/google.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main(): Promise<void> {
  const credentialsPath =
    process.env.GOOGLE_CREDENTIALS_PATH?.trim() ||
    resolveCredentialsPath();
  const tokenPath =
    process.env.GOOGLE_TOKEN_PATH?.trim() || resolveTokenPath();

  console.error(`[auth:google] credentials: ${credentialsPath}`);
  console.error(`[auth:google] token output: ${tokenPath}`);
  console.error(`[auth:google] scopes:\n  - ${GOOGLE_SCOPES.join("\n  - ")}`);
  console.error(
    "[auth:google] Waiting for Google consent in your browser…\n",
  );

  await authorizeInteractive({
    credentialsPath,
    tokenPath,
    scopes: [...GOOGLE_SCOPES],
  });

  console.error("\n[auth:google] Done. token.json is ready.");
  console.error(
    `[auth:google] Project root: ${root}\nKeep credentials.json and token.json out of git.`,
  );
}

main().catch((error) => {
  console.error(
    "[auth:google] Failed:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
