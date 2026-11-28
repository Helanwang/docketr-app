// The "kitchen" for step 1: sends one document to Claude and gets back
// structured details, each with the exact line it came from.
// This file only runs on the server, so the API key never reaches the browser.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { OrganizeFields, ORGANIZE_RULES } from "@/lib/organize";
import { pdfText } from "@/lib/pdf-text";
import { claudeClient } from "@/lib/claude";

// The shape we ask Claude to fill in. Zod checks the answer matches it.
export const DocumentDetailsSchema = z.object({
  title: z
    .string()
    .describe("Short name for the document, e.g. 'Apartment lease, 2420 Durant Ave'"),
  document_type: z
    .string()
    .describe("e.g. lease, receipt, bill, warranty, medical, insurance, letter, other"),
  summary: z.string().describe("One or two plain sentences on what this document is"),
  about: z
    .string()
    .describe(
      "One full sentence, at most 22 words, for the top of the document's page: what kind of document this is, who issued it, and what it is for. Plain words, no owner's name, ends with a period. e.g. 'A June 2026 offer letter from Morgan Stanley for a part-time wealth management internship in Menlo Park.'",
    ),
  one_liner: z
    .string()
    .describe(
      "One short line under 60 characters for a list view: what it is plus the key point, no names of the owner, no full sentence, no ending period. e.g. 'Wage and income record for 2024 taxes', 'Rent $2,400/mo, lease ends Jul 31'",
    ),
  ...OrganizeFields.shape,
  full_text: z
    .string()
    .describe(
      "The complete text of the document transcribed word for word in reading order, so questions can be answered from it later. Put each printed line or sentence on its own line (separate lines with a newline), never one long paragraph. Do not summarize.",
    ),
  details: z.array(
    z.object({
      kind: z.enum(["deadline", "date", "amount", "name", "other"]),
      label: z.string().describe("What this is, e.g. 'Rent due', 'Security deposit', 'Landlord'"),
      value: z.string().describe("The detail as written in the document"),
      date_iso: z
        .string()
        .nullable()
        .describe("YYYY-MM-DD if this detail is a specific calendar date, otherwise null"),
      source_line: z
        .string()
        .describe("The exact text copied word for word from the document that this detail came from"),
    }),
  ),
});

export type DocumentDetails = z.infer<typeof DocumentDetailsSchema>;

// The model that reads uploads. Opus unless a test asks for another.
export const UPLOAD_MODEL = "claude-opus-5-5";
// How much the model thinks before writing the details (thinking is billed like writing).
export type Effort = "low" | "medium" | "high";
export const UPLOAD_EFFORT: Effort = "medium";

export const SUPPORTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "application/pdf",
] as const;
export type SupportedType = (typeof SUPPORTED_TYPES)[number];

const INSTRUCTIONS = `You read personal documents (leases, receipts, bills, warranties, medical and insurance papers, letters) for one person and pull out what they would need to act on or keep as proof.

Find every important:
- deadline: anything the person must do by a date (pay, return, renew, reply, cancel, schedule)
- date: other dates that matter (start, end, purchase, appointment, warranty expiry)
- amount: money (prices, fees, deposits, totals, penalties)
- name: people, companies, addresses, account or policy numbers
- other: anything else they would want to find later

For each detail, source_line must be copied exactly from the document, word for word, so the person can check it. Never invent or reword a source line. If something is unclear or unreadable, leave it out rather than guess.
List deadlines first, then the rest in the order they appear. Today's date is ${new Date().toISOString().slice(0, 10)}; use it only to resolve dates written without a year.`;

export type Extracted = { details: DocumentDetails; usage: Anthropic.Beta.BetaUsage; mode: "read-file" | "pdf-text" };

// Path A (photos and scanned PDFs): Claude reads the file itself and types up the full text.
export async function extractDetails(
  fileBase64: string,
  mediaType: SupportedType,
  existingFolders = "",
  model: string = UPLOAD_MODEL,
  effort: Effort = UPLOAD_EFFORT,
): Promise<Extracted> {
  const client = claudeClient(); // reads ANTHROPIC_API_KEY from .env.local

  const fileBlock: Anthropic.Beta.BetaContentBlockParam =
    mediaType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: mediaType, data: fileBase64 } }
      : { type: "image", source: { type: "base64", media_type: mediaType, data: fileBase64 } };

  const response = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    // If Claude's safety check declines a document, retry on a backup model automatically.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort,
      format: betaZodOutputFormat(DocumentDetailsSchema),
    },
    system: `${INSTRUCTIONS}\n\n${ORGANIZE_RULES}\n${existingFolders}`,
    messages: [
      {
        role: "user",
        content: [fileBlock, { type: "text", text: "Pull out the key details from this document." }],
      },
    ],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined to read this document.");
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new Error("Claude couldn't finish reading this document. Try a clearer photo or a shorter file.");
  }
  return { details: response.parsed_output, usage: response.usage, mode: "read-file" };
}

// The same fields minus full_text: for text PDFs we already have the full text for free.
const DetailsOnlySchema = DocumentDetailsSchema.omit({ full_text: true });

// Path B (PDFs that carry their own text): the text is pulled out for free (lib/pdf-text.ts),
// and Claude only reads it and writes the short list of details. Writing out a whole document
// word for word was the most expensive part of an upload; this skips it.
export async function extractDetailsFromText(
  text: string,
  existingFolders = "",
  model: string = UPLOAD_MODEL,
  effort: Effort = UPLOAD_EFFORT,
): Promise<Extracted> {
  const client = claudeClient();
  const response = await client.beta.messages.parse({
    model,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort,
      format: betaZodOutputFormat(DetailsOnlySchema),
    },
    system: `${INSTRUCTIONS}\n\nThe document below is the text copied out of a PDF, one printed line per line (values typed into form boxes are included on their line). Every source_line must be copied exactly from this text.\n\n${ORGANIZE_RULES}\n${existingFolders}`,
    messages: [
      {
        role: "user",
        content: [
          { type: "document", source: { type: "text", media_type: "text/plain", data: text }, title: "Document text" },
          { type: "text", text: "Pull out the key details from this document." },
        ],
      },
    ],
  });
  if (response.stop_reason === "refusal") throw new Error("Claude declined to read this document.");
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new Error("Claude couldn't finish reading this document. Try a shorter file.");
  }
  return { details: { ...response.parsed_output, full_text: text }, usage: response.usage, mode: "pdf-text" };
}

// Picks the cheapest path that works: PDFs with their own text use Path B (free text copy +
// short details); photos and scanned PDFs use Path A (Claude reads the file).
// `prefer: "read-file"` forces Path A (used only to compare the two in testing).
export async function readDocument(
  bytes: Buffer,
  mediaType: SupportedType,
  existingFolders = "",
  prefer: "auto" | "read-file" = "auto",
  model: string = UPLOAD_MODEL,
  effort: Effort = UPLOAD_EFFORT,
): Promise<Extracted> {
  if (mediaType === "application/pdf" && prefer === "auto") {
    try {
      const tCopy = Date.now();
      const pdf = await pdfText(new Uint8Array(bytes));
      console.log(`[upload-timing] pdf text copy ${Date.now() - tCopy}ms, ${pdf.text.length} characters, text found: ${pdf.hasText}`);
      if (pdf.hasText) {
        const tClaude = Date.now();
        const result = await extractDetailsFromText(pdf.text, existingFolders, model, effort);
        const out = (result.usage as { output_tokens?: number } | undefined)?.output_tokens;
        console.log(`[upload-timing] Claude (${model}, effort ${effort}, text path) ${Date.now() - tClaude}ms, ${out ?? "?"} output tokens`);
        return result;
      }
    } catch (e) {
      // A PDF that pdf.js can't open still goes to Claude below.
      console.error("PDF text copy failed:", e instanceof Error ? e.message : e);
    }
  }
  const tRead = Date.now();
  const result = await extractDetails(bytes.toString("base64"), mediaType, existingFolders, model, effort);
  const out = (result.usage as { output_tokens?: number } | undefined)?.output_tokens;
  console.log(`[upload-timing] Claude (${model}, effort ${effort}, whole-file path) ${Date.now() - tRead}ms, ${out ?? "?"} output tokens`);
  return result;
}

// ---------------------------------------------------------------------------------------------
// Batch reading (half price, finishes in the background). Builds exactly the same request as
// the instant path above, so the reading is identical; only the delivery differs.

export type BatchRead = {
  params: Anthropic.Beta.Messages.Batches.BatchCreateParams.Request["params"];
  mode: "pdf-text" | "read-file";
  fullText: string | null;
};

export async function buildBatchRead(bytes: Buffer, mediaType: SupportedType, existingFolders = ""): Promise<BatchRead> {
  if (mediaType === "application/pdf") {
    try {
      const pdf = await pdfText(new Uint8Array(bytes));
      if (pdf.hasText) {
        return {
          mode: "pdf-text",
          fullText: pdf.text,
          params: {
            model: UPLOAD_MODEL,
            max_tokens: 16000,
            output_config: { effort: UPLOAD_EFFORT, format: betaZodOutputFormat(DetailsOnlySchema) },
            system: `${INSTRUCTIONS}\n\nThe document below is the text copied out of a PDF, one printed line per line (values typed into form boxes are included on their line). Every source_line must be copied exactly from this text.\n\n${ORGANIZE_RULES}\n${existingFolders}`,
            messages: [
              {
                role: "user",
                content: [
                  { type: "document", source: { type: "text", media_type: "text/plain", data: pdf.text }, title: "Document text" },
                  { type: "text", text: "Pull out the key details from this document." },
                ],
              },
            ],
          },
        };
      }
    } catch (e) {
      console.error("PDF text copy failed:", e instanceof Error ? e.message : e);
    }
  }
  const data = bytes.toString("base64");
  const fileBlock: Anthropic.Beta.BetaContentBlockParam =
    mediaType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: mediaType, data } }
      : { type: "image", source: { type: "base64", media_type: mediaType, data } };
  return {
    mode: "read-file",
    fullText: null,
    params: {
      model: UPLOAD_MODEL,
      max_tokens: 16000,
      output_config: { effort: UPLOAD_EFFORT, format: betaZodOutputFormat(DocumentDetailsSchema) },
      system: `${INSTRUCTIONS}\n\n${ORGANIZE_RULES}\n${existingFolders}`,
      messages: [{ role: "user", content: [fileBlock, { type: "text", text: "Pull out the key details from this document." }] }],
    },
  };
}

// Turns one finished batch result into document details, checked against the same schema.
export function parseBatchRead(message: Anthropic.Beta.BetaMessage, mode: string, fullText: string | null): DocumentDetails {
  if (message.stop_reason === "refusal") throw new Error("Claude declined to read this document.");
  if (message.stop_reason === "max_tokens") throw new Error("Claude couldn't finish reading this document.");
  const text = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  const json = JSON.parse(text);
  if (mode === "pdf-text") {
    const parsed = DetailsOnlySchema.parse(json);
    return { ...parsed, full_text: fullText ?? "" };
  }
  return DocumentDetailsSchema.parse(json);
}
