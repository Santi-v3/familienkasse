-- Familienkasse: Datenbank einrichten
-- In Supabase: SQL Editor → New query → diesen ganzen Text einfügen → Run.
-- Man kann das Skript gefahrlos mehrmals ausführen.

-- Familien (ein "Haushalt" mit Einladungscode)
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Familie' check (char_length(name) between 1 and 60),
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

-- Wer gehört zu welcher Familie
create table if not exists public.memberships (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships(user_id);

-- Alle Einträge der App (Mitglieder, Gruppen, Ausgaben, Zahlungen) als JSON-Dokumente
create table if not exists public.docs (
  household_id uuid not null references public.households(id) on delete cascade,
  col          text not null check (col in ('members','groups','expenses','payments')),
  id           text not null check (char_length(id) between 1 and 100),
  data         jsonb not null check (pg_column_size(data) < 262144),
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid(),
  primary key (household_id, col, id)
);

-- Hilfsfunktion: ist die angemeldete Person Mitglied dieser Familie?
create or replace function public.is_member(h uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships where household_id = h and user_id = auth.uid());
$$;

-- Familie anlegen (die anlegende Person wird automatisch Mitglied)
create or replace function public.create_household(p_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.households(name, created_by)
    values (coalesce(nullif(trim(p_name), ''), 'Familie'), auth.uid())
    returning id into h;
  insert into public.memberships(household_id, user_id) values (h, auth.uid());
  return h;
end $$;

-- Mit Einladungscode beitreten
create or replace function public.join_household(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id into h from public.households where invite_code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  if h is null then raise exception 'invalid invite code'; end if;
  insert into public.memberships(household_id, user_id) values (h, auth.uid()) on conflict do nothing;
  return h;
end $$;

revoke all on function public.create_household(text) from public, anon;
revoke all on function public.join_household(text)   from public, anon;
revoke all on function public.is_member(uuid)        from public, anon;
grant execute on function public.create_household(text) to authenticated;
grant execute on function public.join_household(text)   to authenticated;
grant execute on function public.is_member(uuid)        to authenticated;

-- Zugriffsschutz: jede Person sieht nur die Daten der eigenen Familie
alter table public.households  enable row level security;
alter table public.memberships enable row level security;
alter table public.docs        enable row level security;

drop policy if exists "hh_read"   on public.households;
drop policy if exists "hh_update" on public.households;
create policy "hh_read"   on public.households for select to authenticated using (public.is_member(id));
create policy "hh_update" on public.households for update to authenticated using (public.is_member(id)) with check (public.is_member(id));

drop policy if exists "mem_read"  on public.memberships;
drop policy if exists "mem_leave" on public.memberships;
create policy "mem_read"  on public.memberships for select to authenticated using (public.is_member(household_id));
create policy "mem_leave" on public.memberships for delete to authenticated using (user_id = auth.uid());

drop policy if exists "docs_all" on public.docs;
create policy "docs_all" on public.docs for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

grant select, update on public.households to authenticated;
grant select, delete on public.memberships to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
revoke all on public.households, public.memberships, public.docs from anon;

-- Live-Updates für alle Geräte
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- Fotos: privater Speicher, Ordner je Familie
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic','image/heif'])
on conflict (id) do nothing;

drop policy if exists "photos_read"   on storage.objects;
drop policy if exists "photos_insert" on storage.objects;
drop policy if exists "photos_delete" on storage.objects;
create policy "photos_read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] in (select household_id::text from public.memberships where user_id = auth.uid()));
create policy "photos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] in (select household_id::text from public.memberships where user_id = auth.uid()));
create policy "photos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] in (select household_id::text from public.memberships where user_id = auth.uid()));
