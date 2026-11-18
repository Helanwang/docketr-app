-- Update 19: one full sentence on what a document is, shown at the top of its page (2026-11-18).
-- The longer `summary` stays: Ask uses it to pick documents.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
alter table public.documents add column if not exists about text;   -- e.g. "A June 2026 offer letter from Morgan Stanley for a part-time wealth management internship in Menlo Park."
