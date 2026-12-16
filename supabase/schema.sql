-- Palabrista cloud table. Paste into Supabase → SQL Editor → Run (safe to re-run).
-- Lives in the same Supabase project as Executive Function, so the same email + password signs in.
-- One row per record (see src/data/keys.js). Every row belongs to one signed-in user
-- (row-level security), and an update only applies if its edit time (mtime) is newer.

create table if not exists public.palabrista_records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  key text not null,
  value jsonb,
  deleted boolean not null default false,
  mtime timestamptz not null,
  server_ts timestamptz not null default clock_timestamp(),
  primary key (user_id, key)
);

-- sync pulls "everything changed since", in server_ts order
create index if not exists palabrista_records_pull on public.palabrista_records (user_id, server_ts, key);

create or replace function public.palabrista_lww() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.mtime < old.mtime then
    return null; -- a stale edit from a device that was offline: keep the newer row
  end if;
  new.server_ts := clock_timestamp();
  return new;
end $$;

drop trigger if exists palabrista_lww on public.palabrista_records;
create trigger palabrista_lww before insert or update on public.palabrista_records
  for each row execute function public.palabrista_lww();

alter table public.palabrista_records enable row level security;

drop policy if exists "own rows: read" on public.palabrista_records;
drop policy if exists "own rows: add" on public.palabrista_records;
drop policy if exists "own rows: change" on public.palabrista_records;
drop policy if exists "own rows: remove" on public.palabrista_records;
create policy "own rows: read" on public.palabrista_records for select using (user_id = auth.uid());
create policy "own rows: add" on public.palabrista_records for insert with check (user_id = auth.uid());
create policy "own rows: change" on public.palabrista_records for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows: remove" on public.palabrista_records for delete using (user_id = auth.uid());

-- ── Capture from outside the app ─────────────────────────────────────────────────────────────
-- The iPhone Shortcut and the browser extension save words without signing in: they send a
-- capture token (made in Palabrista → Settings, shown once) and a small item. Only the token's
-- SHA-256 is stored. The item lands as a `capture:<id>` record marked `arrived`, and the app
-- files it into the Inbox (src/model/arrival.js). Making a new token replaces the old one.

create table if not exists public.palabrista_capture_tokens (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.palabrista_capture_tokens enable row level security;
drop policy if exists "own token" on public.palabrista_capture_tokens;
create policy "own token" on public.palabrista_capture_tokens for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.palabrista_capture(p_token text, p_item jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid;
  new_id text;
begin
  select user_id into uid from public.palabrista_capture_tokens
    where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
  if uid is null then
    raise exception 'Unknown capture token. Make a new one in Palabrista → Settings.' using errcode = '28000';
  end if;
  if jsonb_typeof(p_item) <> 'object' or pg_column_size(p_item) > 20000 then
    raise exception 'The capture is not an object, or is too big.' using errcode = '22023';
  end if;
  new_id := replace(gen_random_uuid()::text, '-', '');
  insert into public.palabrista_records (user_id, key, value, deleted, mtime)
  values (uid, 'capture:' || new_id,
          p_item || jsonb_build_object('id', new_id, 'arrived', true, 'createdAt', floor(extract(epoch from now()) * 1000)),
          false, now());
  return new_id;
end $$;

revoke all on function public.palabrista_capture(text, jsonb) from public;
grant execute on function public.palabrista_capture(text, jsonb) to anon, authenticated;
