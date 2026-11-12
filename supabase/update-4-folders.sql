-- Update 4: automatic file names and folders (the file tree).
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.
alter table public.documents add column if not exists display_name text;   -- the clean name Docketr gives the file
alter table public.documents add column if not exists folder_path text[];   -- e.g. {Home,"Apartment at 2420 Durant",2025}
