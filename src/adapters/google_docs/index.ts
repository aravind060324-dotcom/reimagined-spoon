import { google, docs_v1 } from "googleapis";
import type { AppConfig } from "../../config/env.js";
import { getAuthorizedOAuthClient } from "../../auth/google.js";
import { ToolError } from "../../errors/map.js";

export type AppendResult = {
  title: string;
  url: string;
  documentId: string;
};

export class GoogleDocsAdapter {
  constructor(private readonly docs: docs_v1.Docs) {}

  static async fromConfig(config: AppConfig): Promise<GoogleDocsAdapter> {
    try {
      const auth = await getAuthorizedOAuthClient(config);
      const docs = google.docs({ version: "v1", auth });
      return new GoogleDocsAdapter(docs);
    } catch (error) {
      if (error instanceof ToolError) throw error;
      const message =
        error instanceof Error ? error.message : "Google auth failed";
      throw new ToolError(
        `Failed to authenticate with Google Docs API. Ensure credentials.json exists and run npm run auth:google. Detail: ${message}`,
      );
    }
  }

  async append(params: {
    documentId: string;
    content: string;
    addTimestamp: boolean;
  }): Promise<AppendResult> {
    const { documentId, addTimestamp } = params;
    let content = params.content;

    if (addTimestamp) {
      const stamp = new Date().toISOString();
      content = `[${stamp}]\n${content}`;
    }

    let document: docs_v1.Schema$Document;
    try {
      const getResponse = await this.docs.documents.get({ documentId });
      document = getResponse.data;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "document get failed";
      throw new ToolError(
        `Unable to open Google Doc "${documentId}": ${message}`,
      );
    }

    const endIndex = document.body?.content
      ?.map((el) => el.endIndex ?? 0)
      .reduce((max, n) => Math.max(max, n), 1);

    const insertIndex = Math.max((endIndex ?? 1) - 1, 1);
    const textToInsert = content.endsWith("\n") ? content : `${content}\n`;

    try {
      await this.docs.documents.batchUpdate({
        documentId,
        requestBody: {
          requests: [
            {
              insertText: {
                location: { index: insertIndex },
                text: textToInsert.startsWith("\n")
                  ? textToInsert
                  : `\n${textToInsert}`,
              },
            },
          ],
        },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "batchUpdate failed";
      throw new ToolError(
        `Failed to append to Google Doc "${documentId}": ${message}`,
      );
    }

    const title = document.title || "Untitled";
    const url = `https://docs.google.com/document/d/${documentId}/edit`;

    return { title, url, documentId };
  }
}

let cached: GoogleDocsAdapter | undefined;

export async function getGoogleDocsAdapter(
  config: AppConfig,
): Promise<GoogleDocsAdapter> {
  if (!cached) {
    cached = await GoogleDocsAdapter.fromConfig(config);
  }
  return cached;
}
