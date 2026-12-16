-- The Claude connector (supabase/functions/palabrista-mcp). Paste into the Supabase SQL Editor and run; safe to re-run.
--
-- The private link pasted into the Claude app ends in a random key; only its SHA-256 is kept here.
-- The app makes the row (Settings → Claude connector; a new link replaces the old one); the
-- palabrista-mcp function looks the hash up and then reads and writes that account's palabrista_records.
create table if not exists public.palabrista_connector_keys (
  key_hash text primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
alter table public.palabrista_connector_keys enable row level security;
drop policy if exists own_rows on public.palabrista_connector_keys;
create policy own_rows on public.palabrista_connector_keys for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
