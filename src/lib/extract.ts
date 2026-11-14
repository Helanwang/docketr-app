// The "kitchen" for step 1: sends one document to Claude and gets back
// structured details, each with the exact line it came from.
// This file only runs on the server, so the API key never reaches the browser.

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { OrganizeFields, ORGANIZE_RULES } from "@/lib/organize";

// The shape we ask Claude to fill in. Zod checks the answer matches it.
export const DocumentDetailsSchema = z.object({
  title: z
    .string()
    .describe("Short name for the document, e.g. 'Apartment lease, 2420 Durant Ave'"),
  document_type: z
    .string()
    .describe("e.g. lease, receipt, bill, warranty, medical, insurance, letter, other"),
  summary: z.string().describe("One or two plain sentences on what this document is"),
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

export async function extractDetails(
  fileBase64: string,
  mediaType: SupportedType,
  existingFolders = "",
): Promise<DocumentDetails> {
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY from .env.local

  const fileBlock: Anthropic.Beta.BetaContentBlockParam =
    mediaType === "application/pdf"
      ? { type: "document", source: { type: "base64", media_type: mediaType, data: fileBase64 } }
      : { type: "image", source: { type: "base64", media_type: mediaType, data: fileBase64 } };

  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    // If Claude's safety check declines a document, retry on a backup model automatically.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: "medium",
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
  return response.parsed_output;
}
