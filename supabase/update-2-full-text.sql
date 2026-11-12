-- Update 2: store each document's full text so questions can be answered with exact quotes.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
alter table public.documents add column if not exists full_text text;
