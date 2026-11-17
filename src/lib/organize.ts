// Automatic names and folders.
// Every document gets: a clean file name, and a place in the tree: area > thing > year.
// New uploads get this from the same Claude call that reads them.
// Older documents get it from a cheap text-only call (organizeFromSummary).

import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { claudeClient } from "@/lib/claude";

// Top level of the tree. Fixed on purpose, so everyone's tree looks familiar.
export const AREAS = [
  "Home",
  "Car",
  "Health",
  "Money",
  "Taxes",
  "Purchases & warranties",
  "ID",
  "Immigration",
  "Work",
  "School",
  "Other",
] as const;

export const OrganizeFields = z.object({
  display_name: z
    .string()
    .describe(
      "A clean file name without extension, formatted '<YYYY-MM> <Issuer or place> <what it is>', e.g. '2025-08 Nevada DMV Interim License' or '2026-01 Bayview Apartment Lease'. Use the document's own date. Omit the month if only the year is known; omit the date entirely if undated. The date goes only at the start: never repeat a year, tax year or school year later in the name (write '2024 IRS Wage and Income Transcript', not 'IRS Wage and Income Transcript 2024'); for a tax form use its tax year, for a school or aid year use the year it starts. Max 60 characters, no slashes.",
    ),
  area: z.enum(AREAS).describe("The life area this document belongs to."),
  topic: z
    .string()
    .describe(
      "The specific thing this belongs to, as a short folder name, e.g. 'Apartment at 2420 Durant', 'Honda Civic', 'Dental', 'Nevada driver license', 'Federal taxes'. If an existing folder in the list fits, reuse its exact name so related papers end up together.",
    ),
  year: z
    .string()
    .describe("The year on the document as four digits, e.g. '2025'. Use 'Undated' if there is no date."),
});
export type Organized = z.infer<typeof OrganizeFields>;

export const ORGANIZE_RULES = `Each document also gets a clean file name and a folder: area > topic > year. Reuse an existing folder name exactly when the document fits it (same apartment, same car), so related papers stay together. Create a new topic only when nothing fits.`;

// Documents filed before the areas were split still say "ID & immigration", "Work & school" or
// "Money & taxes". This shows them under the new areas (by their topic folder) without touching the
// database. supabase/update-13-split-areas.sql makes the same change permanent; this is a no-op after.
const SPLIT: Record<string, { to: string; topics: string[]; rest: string }> = {
  "ID & immigration": { to: "Immigration", topics: ["Asylum application (I-589)", "Employment authorization (I-765)", "USCIS biometrics"], rest: "ID" },
  "Work & school": { to: "Work", topics: ["Morgan Stanley internship"], rest: "School" },
  "Money & taxes": { to: "Taxes", topics: ["Federal taxes"], rest: "Money" },
};
export function splitArea(path: string[] | null): string[] | null {
  const rule = path && SPLIT[path[0]];
  if (!path || !rule) return path;
  return [rule.topics.includes(path[1]) ? rule.to : rule.rest, ...path.slice(1)];
}

export function toFolderPath(o: Organized): string[] {
  return [o.area, o.topic.trim() || "General", o.year.trim() || "Undated"];
}

// "Home / Apartment at 2420 Durant" lines, so Claude can reuse existing topics.
export function topicsHint(paths: (string[] | null)[]): string {
  const seen = new Set<string>();
  for (const raw of paths) {
    const p = splitArea(raw);
    if (p && p.length >= 2) seen.add(`${p[0]} / ${p[1]}`);
  }
  return seen.size ? `Existing folders (reuse the exact name when one fits):\n${[...seen].join("\n")}` : "No folders exist yet.";
}

type Summary = { title: string; document_type: string; summary: string; details: unknown };

// For documents uploaded before this feature: work from what we saved, no file re-read.
export async function organizeFromSummary(doc: Summary, existing: string): Promise<Organized> {
  const client = claudeClient();
  const response = await client.beta.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 2000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: betaZodOutputFormat(OrganizeFields) },
    system: `You file personal documents. ${ORGANIZE_RULES}\n\n${existing}`,
    messages: [
      {
        role: "user",
        content: `Title: ${doc.title}\nType: ${doc.document_type}\nSummary: ${doc.summary}\nDetails: ${JSON.stringify(doc.details).slice(0, 4000)}`,
      },
    ],
  });
  if (!response.parsed_output) throw new Error("Couldn't organize this document.");
  return response.parsed_output;
}

// Make a safe file name for downloads: "<display name>.<ext>"
export function downloadName(displayName: string | null, fallback: string, mime: string): string {
  const ext = mime === "application/pdf" ? "pdf" : mime.split("/")[1]?.replace("jpeg", "jpg") || "file";
  const base = (displayName || fallback).replace(/[\\/:*?"<>|]+/g, "-").trim().slice(0, 80) || "document";
  return `${base}.${ext}`;
}
