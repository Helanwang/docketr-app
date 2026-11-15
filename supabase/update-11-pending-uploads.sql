-- Update 11: files waiting to be read at half price (batch reading for multi-file uploads).
-- Paste into Supabase -> SQL Editor -> New query -> Run. Safe to run once.

create table if not exists public.pending_uploads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  file_path text not null,          -- the original, already saved privately in storage
  file_name text not null,
  mime_type text not null,
  batch_id text,                    -- Anthropic's batch this file is being read in
  mode text not null,               -- "pdf-text" or "read-file" (how it is being read)
  full_text text,                   -- for text PDFs: the text copied out for free
  status text not null default 'reading' check (status in ('reading', 'failed')),
  error text,
  created_at timestamptz not null default now()
);

alter table public.pending_uploads enable row level security;

-- You can see, add, change and remove only your own waiting files.
create policy "Users read their own pending uploads" on public.pending_uploads for select to authenticated using (user_id = auth.uid());
create policy "Users add their own pending uploads" on public.pending_uploads for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their own pending uploads" on public.pending_uploads for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Users delete their own pending uploads" on public.pending_uploads for delete to authenticated using (user_id = auth.uid());
