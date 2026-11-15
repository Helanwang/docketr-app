-- Update 15: remember which documents you filed by hand.
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
-- The "Auto-organize" button re-sorts everything EXCEPT documents you moved yourself
-- (or that sit in a folder you renamed), so your own choices are never undone.

alter table public.documents add column if not exists folder_manual boolean not null default false;
