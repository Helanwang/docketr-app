-- Update 9: a short one-line description for the Documents list.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
alter table public.documents add column if not exists one_liner text;   -- e.g. "IRS wage transcript for 2024 taxes"
