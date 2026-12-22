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

-- ---------------------------------------------------------------------------
-- Einstellungen der Familie, Mitteilungen, Konto löschen
-- ---------------------------------------------------------------------------
alter table public.households add column if not exists settings jsonb not null default '{}'::jsonb;

-- Geräte, die Mitteilungen bekommen
create table if not exists public.push_subscriptions (
  endpoint     text primary key check (char_length(endpoint) < 1000),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  prefs        jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists push_household_idx on public.push_subscriptions(household_id);

-- Schlüssel der Edge Function "notify"; ohne Regel kommt nur die Funktion selbst heran
create table if not exists public.app_secrets (name text primary key, value jsonb not null);

alter table public.push_subscriptions enable row level security;
alter table public.app_secrets        enable row level security;
drop policy if exists "push_own" on public.push_subscriptions;
create policy "push_own" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_member(household_id));
revoke all on public.push_subscriptions, public.app_secrets from anon, authenticated;
grant select, update, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.app_secrets to service_role;
grant select on public.memberships to service_role;

-- Gerät anmelden. Wechselt auf einem Gerät die Person, gehört es danach ihr.
create or replace function public.save_push(p_household uuid, p_endpoint text, p_p256dh text, p_auth text, p_prefs jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_household) then raise exception 'not a member'; end if;
  insert into public.push_subscriptions(endpoint, household_id, user_id, p256dh, auth, prefs)
    values (p_endpoint, p_household, auth.uid(), p_p256dh, p_auth, coalesce(p_prefs, '{}'::jsonb))
    on conflict (endpoint) do update set household_id = excluded.household_id, user_id = excluded.user_id,
      p256dh = excluded.p256dh, auth = excluded.auth, prefs = excluded.prefs;
end $$;

-- Eigenes Konto löschen; die Einträge der Familie bleiben erhalten
create or replace function public.delete_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.save_push(uuid, text, text, text, jsonb) from public, anon;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.save_push(uuid, text, text, text, jsonb) to authenticated;
grant execute on function public.delete_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Hilfe: Fehler und Wünsche melden
-- ---------------------------------------------------------------------------
create table if not exists public.feedback (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind         text not null check (kind in ('bug','idea','question','crash')),
  message      text not null check (char_length(message) between 1 and 2000),
  details      jsonb not null default '{}'::jsonb check (pg_column_size(details) < 16384),
  status       text not null default 'open' check (status in ('open','working','done','declined')),
  answer       text not null default '' check (char_length(answer) <= 2000),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists feedback_user_idx on public.feedback(user_id, created_at);
alter table public.feedback enable row level security;

-- Höchstens 30 Meldungen pro Person und Tag
create or replace function public.may_report()
returns boolean language sql stable security definer set search_path = public as $$
  select count(*) < 30 from public.feedback where user_id = auth.uid() and created_at > now() - interval '1 day';
$$;
drop policy if exists "feedback_read"   on public.feedback;
drop policy if exists "feedback_insert" on public.feedback;
create policy "feedback_read"   on public.feedback for select to authenticated using (user_id = auth.uid());
create policy "feedback_insert" on public.feedback for insert to authenticated
  with check (user_id = auth.uid() and public.is_member(household_id) and public.may_report() and status = 'open' and answer = '');
revoke all on public.feedback from anon, authenticated;
grant select on public.feedback to authenticated;
grant insert (household_id, kind, message, details) on public.feedback to authenticated;
revoke all on function public.may_report() from public, anon;
grant execute on function public.may_report() to authenticated;

-- Zugang für den Claude-Wächter: ein eigener Schlüssel, der NUR Meldungen lesen und
-- beantworten kann, aber keine Ausgaben, Namen oder Konten der Familie sieht.
insert into public.app_secrets(name, value)
  values ('watch_key', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
  on conflict (name) do nothing;

create or replace function public.watch_ok(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_secrets where name = 'watch_key' and value = to_jsonb(p_key));
$$;
create or replace function public.watch_feedback(p_key text)
returns table (id uuid, kind text, message text, details jsonb, status text, answer text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.watch_ok(p_key) then raise exception 'wrong key'; end if;
  return query select f.id, f.kind, f.message, f.details, f.status, f.answer, f.created_at
    from public.feedback f where f.status in ('open', 'working') order by f.created_at limit 100;
end $$;
create or replace function public.watch_answer(p_key text, p_id uuid, p_status text, p_answer text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.watch_ok(p_key) then raise exception 'wrong key'; end if;
  update public.feedback set status = p_status, answer = left(coalesce(p_answer, ''), 2000), updated_at = now() where id = p_id;
end $$;
revoke all on function public.watch_ok(text) from public, anon, authenticated;
revoke all on function public.watch_feedback(text) from public;
revoke all on function public.watch_answer(text, uuid, text, text) from public;
grant execute on function public.watch_feedback(text) to anon, authenticated;
grant execute on function public.watch_answer(text, uuid, text, text) to anon, authenticated;

-- Dieser Schlüssel gehört in die Umgebung des Claude-Wächters (Variable WATCH_KEY)
select value #>> '{}' as watch_key from public.app_secrets where name = 'watch_key';
