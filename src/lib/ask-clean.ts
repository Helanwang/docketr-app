// Small clean-ups for Ask answers (kept here so they can be tested on their own).

// The model's own working text sometimes slips into an answer ("Rewriting to match the style rules:").
export const LEAK =
  /\blet me (?!know\b)\w+|required (?:natural )?form|as instructed|per the instructions|\bformat (?:that|this) properly|\brewrit(?:e|ing) (?:to|this|that|it)\b|style rules|\bto match the (?:style|format|rules)\b|\bhere(?:'s| is) (?:the|a) (?:rewritten|revised|corrected) (?:version|answer)\b|\bwait, i should\b|\bcorrected answer\b|\bthe question asks\b/i;

// Last line of defence: drop a short, unsourced piece that is only working text, so it never reaches the person.
// If that would leave nothing, the answer is kept as it is.
export function dropLeaks<T extends { text: string; sources: unknown[] }>(parts: T[]): T[] {
  const kept = parts.filter((p) => !(p.sources.length === 0 && p.text.trim().length < 120 && LEAK.test(p.text)));
  return kept.length > 0 ? kept : parts;
}

// The documents are sent one line per block, and the API glues the cited blocks together with no
// space ("written noticeprior to vacating"). Rebuild the quote from the lines it spans, joined by a space.
// `start` and `end` are block indexes (end is exclusive). Falls back to the API's own text.
export function quoteFromLines(lines: string[] | undefined, start: number, end: number, fallback: string): string {
  if (!lines || !(end > start)) return fallback;
  return lines.slice(start, end).join(" ").replace(/\s+/g, " ").trim() || fallback;
}
