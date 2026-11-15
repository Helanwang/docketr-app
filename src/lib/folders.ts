// Helpers for letting people reorganize their own folders (move a document, rename a folder).
// A document's place is its folder_path: [area, thing, year], or fewer parts if the person wants.

import { isUuid } from "@/lib/deadline-actions";

export const MAX_PARTS = 3;
export const MAX_NAME = 60;

// One folder name: trimmed, one line, no longer than MAX_NAME. Returns null if empty.
export function cleanName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);
  return t || null;
}

// A folder path: 1 to 3 clean names. Returns null if anything is wrong.
export function cleanPath(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > MAX_PARTS) return null;
  const parts = v.map(cleanName);
  return parts.every((p): p is string => p !== null) ? parts : null;
}

export function cleanIds(v: unknown): string[] | null {
  return Array.isArray(v) && v.length >= 1 && v.length <= 200 && v.every(isUuid) ? (v as string[]) : null;
}
