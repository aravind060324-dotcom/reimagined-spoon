import { z } from "zod";

const emailAddress = z
  .string()
  .trim()
  .email("Must be a valid email address");

/**
 * Accept a single address or an array; always normalize to string[].
 */
export const recipientsSchema = z
  .union([emailAddress, z.array(emailAddress).min(1)])
  .transform((value) => (Array.isArray(value) ? value : [value]));

export const sendEmailInputSchema = z.object({
  to: recipientsSchema.describe(
    "Recipient email address or list of addresses",
  ),
  subject: z.string().min(1).describe("Email subject line"),
  body: z
    .string()
    .min(1)
    .describe("Email body as plain text or basic HTML"),
  cc: z
    .array(emailAddress)
    .optional()
    .describe("Optional carbon-copy recipient addresses"),
});

export type SendEmailInput = z.infer<typeof sendEmailInputSchema>;

export const appendToGoogleDocInputSchema = z.object({
  document_id: z
    .string()
    .min(1)
    .describe(
      "Google Doc ID from the document URL (the segment after /d/)",
    ),
  content: z
    .string()
    .min(1)
    .describe("Text block to append at the end of the document"),
  add_timestamp: z
    .boolean()
    .optional()
    .default(false)
    .describe(
      "If true, prepend an ISO-8601 timestamp header before the content",
    ),
});

export type AppendToGoogleDocInput = z.infer<
  typeof appendToGoogleDocInputSchema
>;

/** Shape expected by McpServer.registerTool inputSchema (plain zod fields). */
export const sendEmailToolFields = {
  to: z
    .union([
      z.string().email(),
      z.array(z.string().email()).min(1),
    ])
    .describe("Recipient email address or list of addresses"),
  subject: z.string().min(1).describe("Email subject line"),
  body: z
    .string()
    .min(1)
    .describe("Email body as plain text or basic HTML"),
  cc: z
    .array(z.string().email())
    .optional()
    .describe("Optional carbon-copy recipient addresses"),
};

export const appendToGoogleDocToolFields = {
  document_id: z
    .string()
    .min(1)
    .describe(
      "Google Doc ID from the document URL (the segment after /d/)",
    ),
  content: z
    .string()
    .min(1)
    .describe("Text block to append at the end of the document"),
  add_timestamp: z
    .boolean()
    .optional()
    .default(false)
    .describe(
      "If true, prepend an ISO-8601 timestamp header before the content",
    ),
};
