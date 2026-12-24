-- Familienkasse: Datenbank einrichten
-- In Supabase: SQL Editor → New query → diesen ganzen Text einfügen → Run.
-- Man kann das Skript gefahrlos mehrmals ausführen.

-- Finanzgruppen, z. B. eine Familie, mit Einladungscode
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Familie' check (char_length(name) between 1 and 60),
  invite_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

-- Gelöschte Gruppen bleiben noch 7 Tage und lassen sich so lange zurückholen. Danach löscht sie
-- die Funktion cleanup samt Fotos. Steht hier ein Zeitpunkt, sieht die Gruppe niemand mehr.
alter table public.households add column if not exists delete_after timestamptz;

-- Welches Konto gehört zu welcher Gruppe
create table if not exists public.memberships (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships(user_id);

-- Alle Einträge der App (Mitglieder, Gruppen, Ausgaben, Zahlungen, Nachrichten zu Ausgaben) als JSON-Dokumente
create table if not exists public.docs (
  household_id uuid not null references public.households(id) on delete cascade,
  col          text not null check (col in ('members','groups','expenses','payments','comments')),
  id           text not null check (char_length(id) between 1 and 100),
  data         jsonb not null check (pg_column_size(data) < 262144),
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid(),
  primary key (household_id, col, id)
);

alter table public.docs drop constraint if exists docs_col_check; -- ältere Installationen kannten noch keine Nachrichten
alter table public.docs add constraint docs_col_check check (col in ('members','groups','expenses','payments','comments'));

-- Hilfsfunktion: ist die angemeldete Person Mitglied dieser Familie?
create or replace function public.is_member(h uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m join public.households g on g.id = m.household_id
    where m.household_id = h and m.user_id = auth.uid() and g.delete_after is null);
$$;

revoke all on function public.is_member(uuid)        from public, anon;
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
create policy "mem_read"  on public.memberships for select to authenticated using (public.is_member(household_id));

drop policy if exists "docs_all" on public.docs;
create policy "docs_all" on public.docs for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

grant select on public.households, public.memberships to authenticated;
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
  if p_household is not null and not public.is_member(p_household) then raise exception 'not a member'; end if;
  insert into public.push_subscriptions(endpoint, household_id, user_id, p256dh, auth, prefs)
    values (p_endpoint, p_household, auth.uid(), p_p256dh, p_auth, coalesce(p_prefs, '{}'::jsonb))
    on conflict (endpoint) do update set household_id = excluded.household_id, user_id = excluded.user_id,
      p256dh = excluded.p256dh, auth = excluded.auth, prefs = excluded.prefs;
end $$;

revoke all on function public.save_push(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.save_push(uuid, text, text, text, jsonb) to authenticated;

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
alter table public.feedback alter column household_id drop not null; -- melden geht auch ohne Gruppe
alter table public.feedback drop constraint if exists feedback_household_id_fkey;
alter table public.feedback add constraint feedback_household_id_fkey foreign key (household_id) references public.households(id) on delete set null;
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
  with check (user_id = auth.uid() and (household_id is null or public.is_member(household_id)) and public.may_report() and status = 'open' and answer = '');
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

-- ---------------------------------------------------------------------------
-- Finanzgruppen: Konto und Person gehören fest zusammen
-- ---------------------------------------------------------------------------
-- Jede Person einer Gruppe ist ein Dokument in docs (col = 'members'). Gehört sie zu
-- einem Konto, steht dessen Kennung in data.userId. Diese Verbindung setzen nur die
-- Funktionen hier; von außen kann sie niemand ändern oder sich fremde Personen nehmen.

create or replace function public.protect_members()
returns trigger language plpgsql set search_path = public as $$
declare vorher jsonb; konto text := auth.uid()::text;
begin
  -- Die Funktionen unten laufen als Besitzer der Datenbank und dürfen alles
  if current_user <> 'authenticated' then return coalesce(new, old); end if;
  if tg_op = 'DELETE' then
    if old.col = 'members' and coalesce(old.data->>'userId', '') <> '' then
      raise exception 'Personen mit Konto lassen sich nicht löschen' using errcode = '42501';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and (old.col, old.id, old.household_id) is distinct from (new.col, new.id, new.household_id) then
    raise exception 'Kennung ist fest' using errcode = '42501';
  end if;
  if new.col <> 'members' then return new; end if;
  -- Auch ein „insert … on conflict“ läuft zuerst hier durch, darum den Bestand selbst nachsehen
  select data into vorher from public.docs where household_id = new.household_id and col = new.col and id = new.id;
  if coalesce(vorher->>'userId', '') <> coalesce(new.data->>'userId', '') then
    raise exception 'Konto und Person sind fest verbunden' using errcode = '42501';
  end if;
  if coalesce(vorher->>'userId', '') not in ('', konto) and vorher is distinct from new.data then
    raise exception 'Nur das eigene Profil lässt sich ändern' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists protect_members on public.docs;
create trigger protect_members before insert or update or delete on public.docs
  for each row execute function public.protect_members();

-- Nachrichten zu einer Ausgabe (col = 'comments'): Alle lesen mit, aber niemand schreibt oder löscht im Namen anderer.
create or replace function public.protect_comments()
returns trigger language plpgsql set search_path = public as $$
declare x public.docs := case when tg_op = 'DELETE' then old else new end;
begin
  if current_user <> 'authenticated' or x.col <> 'comments' then return x; end if;
  -- Dasselbe noch einmal schicken ist erlaubt: Bei schlechtem Netz weiß die App nicht, ob es angekommen ist
  if tg_op = 'UPDATE' and new.data is distinct from old.data then
    raise exception 'Nachrichten lassen sich nicht ändern' using errcode = '42501';
  end if;
  if not exists (select 1 from public.docs where household_id = x.household_id and col = 'members'
      and id = x.data->>'by' and data->>'userId' = auth.uid()::text) then
    raise exception 'Nur eigene Nachrichten' using errcode = '42501';
  end if;
  if tg_op <> 'DELETE' and char_length(coalesce(x.data->>'text', '')) not between 1 and 500 then
    raise exception 'Nachricht ist leer oder zu lang' using errcode = '22023';
  end if;
  return x;
end $$;
drop trigger if exists protect_comments on public.docs;
create trigger protect_comments before insert or update or delete on public.docs
  for each row execute function public.protect_comments();

-- Das Profil gehört zum Konto, nicht zur Gruppe: Es bleibt, auch wenn man in keiner Gruppe ist.
-- In den Gruppen steht nur eine Kopie davon (docs, col = 'members'), damit die anderen es sehen.
create table if not exists public.profiles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  name       text not null default '' check (char_length(name) <= 40),
  photo      text not null default '' check (char_length(photo) <= 200),
  color      text not null default '' check (char_length(color) <= 20),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "profile_own" on public.profiles;
create policy "profile_own" on public.profiles for select to authenticated using (user_id = auth.uid());
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

-- Konten von vorher: Profil aus der zuletzt geänderten Person übernehmen, sonst der Name aus der Registrierung
insert into public.profiles(user_id, name, photo, color)
  select u.id, left(coalesce(nullif(d.data->>'name', ''), u.raw_user_meta_data->>'name', ''), 40), coalesce(d.data->>'photo', ''), left(coalesce(d.data->>'color', ''), 20)
  from auth.users u left join lateral (select data from public.docs where col = 'members' and data->>'userId' = u.id::text order by updated_at desc limit 1) d on true
  on conflict (user_id) do nothing;

-- Profilfotos liegen unter konto/<Kennung>/. Sehen darf sie, wer mit der Person in einer Gruppe ist.
create or replace function public.sees_photo(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.photo = p_path and p_path <> '' and (p.user_id = auth.uid() or exists (
    select 1 from public.memberships du where du.user_id = p.user_id and public.is_member(du.household_id))));
$$;
revoke all on function public.sees_photo(text) from public, anon;
grant execute on function public.sees_photo(text) to authenticated;
-- Eigene Profilfotos und Reste aus gelöschten Gruppen darf man löschen, Belege einer bestehenden Gruppe nur als Mitglied
create or replace function public.drops_photo(p_path text, p_owner text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_owner = auth.uid()::text and (split_part(p_path, '/', 1) = 'konto' or not exists (select 1 from public.households where id::text = split_part(p_path, '/', 1)));
$$;
revoke all on function public.drops_photo(text, text) from public, anon;
grant execute on function public.drops_photo(text, text) to authenticated;

drop policy if exists "profile_photos_read"   on storage.objects;
drop policy if exists "profile_photos_insert" on storage.objects;
drop policy if exists "own_photos_delete"     on storage.objects;
create policy "profile_photos_read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (owner_id = auth.uid()::text or public.sees_photo(name)));
create policy "profile_photos_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = 'konto' and (storage.foldername(name))[2] = auth.uid()::text);
create policy "own_photos_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.drops_photo(name, owner_id));

-- Intern: das eigene Konto in einer Gruppe als Person eintragen, mit Name, Foto und Farbe aus dem Profil
create or replace function public.link_me(p_household uuid, p_member text, p_claim text)
returns void language plpgsql security definer set search_path = public as $$
declare konto text := auth.uid()::text; ich public.profiles; nr int;
begin
  perform 1 from public.households where id = p_household for update; -- gleichzeitige Beitritte nacheinander
  if exists (select 1 from public.docs where household_id = p_household and col = 'members' and data->>'userId' = konto) then return; end if;
  insert into public.profiles(user_id, name) values (auth.uid(), left(coalesce(trim(p_member), ''), 40)) on conflict (user_id) do nothing;
  select * into ich from public.profiles where user_id = auth.uid();
  ich.name := coalesce(nullif(ich.name, ''), left(nullif(trim(p_member), ''), 40), 'Ich');
  if coalesce(p_claim, '') <> '' then
    -- War die Person schon ohne Konto eingetragen, behält sie ihre Einträge
    update public.docs set data = data || jsonb_build_object('userId', konto, 'name', ich.name, 'photo', ich.photo, 'archived', false)
        || case when ich.color <> '' then jsonb_build_object('color', ich.color) else '{}'::jsonb end, updated_at = now()
      where household_id = p_household and col = 'members' and id = p_claim and coalesce(data->>'userId', '') = '';
    if found then return; end if;
  end if;
  select count(*) into nr from public.docs where household_id = p_household and col = 'members';
  if ich.color = '' then -- noch keine gewählt: die nächste freie, und die bleibt dann auch in anderen Gruppen
    ich.color := (array['#007aff','#ff2d55','#ff9500','#34c759','#af52de','#5ac8fa','#ffcc00','#a2845e'])[nr % 8 + 1];
    update public.profiles set color = ich.color where user_id = auth.uid();
  end if;
  insert into public.docs(household_id, col, id, data) values (p_household, 'members', 'm-' || gen_random_uuid(),
    jsonb_build_object('name', ich.name, 'photo', ich.photo, 'color', ich.color, 'userId', konto, 'order', nr, 'archived', false, 'createdAt', now()));
end $$;

create or replace function public.create_group(p_name text, p_member text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.households(name, created_by) values (left(coalesce(nullif(trim(p_name), ''), 'Familie'), 60), auth.uid()) returning id into h;
  insert into public.memberships(household_id, user_id) values (h, auth.uid());
  perform public.link_me(h, p_member, null);
  return h;
end $$;

-- Einladungen laufen über Links. Niemand tippt den Schlüssel ab, darum darf er lang sein.
alter table public.households alter column invite_code set default upper(replace(gen_random_uuid()::text, '-', ''));

create or replace function public.group_by_code(p_code text)
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.households where invite_code = upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g')) and delete_after is null;
$$;

-- Offene Einladungen gehören zum Konto, nicht zum Browser. So bleiben sie auch nach einem Neustart und in der frisch
-- installierten App erhalten. Mit einem neuen Einladungslink gelten sie nicht mehr. Zugriff nur über die Funktionen.
create table if not exists public.invites (
  user_id      uuid not null references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  code         text not null,
  created_at   timestamptz not null default now(),
  primary key (user_id, household_id)
);
create index if not exists invites_household_idx on public.invites(household_id);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;

create or replace function public.my_invites()
returns table (id uuid, name text, code text) language sql stable security definer set search_path = public as $$
  select g.id, g.name, i.code from public.invites i join public.households g on g.id = i.household_id and g.invite_code = i.code and g.delete_after is null
  where i.user_id = auth.uid() and not public.is_member(g.id) order by i.created_at desc;
$$;
create or replace function public.drop_invite(p_household uuid)
returns void language sql security definer set search_path = public as $$
  delete from public.invites where user_id = auth.uid() and household_id = p_household;
$$;

-- Vor dem Beitritt: Name der Gruppe und Personen, die noch kein Konto haben. Merkt sich die Einladung.
create or replace function public.preview_group(p_code text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare h uuid := public.group_by_code(p_code);
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if h is null then raise exception 'invalid invite code'; end if;
  if not public.is_member(h) then
    insert into public.invites(user_id, household_id, code) select auth.uid(), h, invite_code from public.households where id = h
      on conflict (user_id, household_id) do update set code = excluded.code, created_at = now();
  end if;
  return jsonb_build_object('id', h, 'name', (select name from public.households where id = h), 'joined', public.is_member(h),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', data->>'name') order by data->>'name')
      from public.docs where household_id = h and col = 'members' and coalesce(data->>'userId', '') = ''), '[]'::jsonb));
end $$;

create or replace function public.join_group(p_code text, p_member text, p_claim text)
returns uuid language plpgsql security definer set search_path = public as $$
declare h uuid := public.group_by_code(p_code);
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if h is null then raise exception 'invalid invite code'; end if;
  insert into public.memberships(household_id, user_id) values (h, auth.uid()) on conflict do nothing;
  perform public.link_me(h, p_member, p_claim);
  delete from public.invites where user_id = auth.uid() and household_id = h;
  return h;
end $$;

-- Für Konten, die vor dieser Regel beigetreten sind
create or replace function public.ensure_me(p_household uuid, p_member text, p_claim text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_household) then raise exception 'not a member'; end if;
  perform public.link_me(p_household, p_member, p_claim);
end $$;

-- Intern: ein Konto aus einer Gruppe lösen. Seine Einträge bleiben, die Person wird archiviert.
create or replace function public.unlink_user(p_household uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.docs set data = data || '{"userId": "", "archived": true, "photo": ""}'::jsonb, updated_at = now()
    where household_id = p_household and col = 'members' and data->>'userId' = p_user::text;
  delete from public.memberships where household_id = p_household and user_id = p_user;
  -- Geht, wer die Gruppe verwaltet, übernimmt das dienstälteste Mitglied; eine leere Gruppe kann niemand mehr zurückholen
  update public.households set created_by = (select user_id from public.memberships where household_id = p_household order by created_at, user_id limit 1)
    where id = p_household and created_by is not distinct from p_user;
  update public.households set delete_after = now() where id = p_household and not exists (select 1 from public.memberships where household_id = p_household);
end $$;

-- Gruppe verlassen (p_user leer) oder ein Konto entfernen (nur wer die Gruppe verwaltet)
create or replace function public.leave_group(p_household uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_household) then raise exception 'not a member'; end if;
  if p_user is not null and p_user <> auth.uid() and not exists (select 1 from public.households where id = p_household and created_by = auth.uid()) then
    raise exception 'only the owner may remove accounts' using errcode = '42501';
  end if;
  if coalesce(p_user, auth.uid()) = auth.uid() and not exists (select 1 from public.memberships where household_id = p_household and user_id <> auth.uid()) then
    update public.households set created_by = auth.uid(), delete_after = now() + interval '7 days' where id = p_household; -- niemand sonst da: wie Löschen
    return;
  end if;
  perform public.unlink_user(p_household, coalesce(p_user, auth.uid()));
end $$;

create or replace function public.delete_group(p_household uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.households set delete_after = now() + interval '7 days' where id = p_household and created_by = auth.uid() and delete_after is null;
  if not found then raise exception 'only the owner may delete the group' using errcode = '42501'; end if;
end $$;

-- Zuletzt gelöschte Gruppen, die man selbst noch zurückholen kann
create or replace function public.deleted_groups()
returns table (id uuid, name text, delete_after timestamptz) language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.delete_after from public.households g where g.created_by = auth.uid() and g.delete_after > now() order by g.delete_after desc;
$$;
create or replace function public.restore_group(p_household uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.households set delete_after = null where id = p_household and created_by = auth.uid() and delete_after > now();
  if not found then raise exception 'group is gone' using errcode = '42501'; end if;
end $$;

-- Neuer Einladungslink, falls der alte in falsche Hände geraten ist
create or replace function public.reset_code(p_household uuid)
returns text language plpgsql security definer set search_path = public as $$
declare neu text;
begin
  update public.households set invite_code = upper(replace(gen_random_uuid()::text, '-', ''))
    where id = p_household and created_by = auth.uid() returning invite_code into neu;
  if neu is null then raise exception 'only the owner may change the code' using errcode = '42501'; end if;
  return neu;
end $$;

-- Eigenes Profil ändern, gilt überall. (p_household stammt von früher und wird nicht mehr beachtet.)
create or replace function public.set_profile(p_household uuid, p_fields jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare erlaubt jsonb;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select coalesce(jsonb_object_agg(key, to_jsonb(left(trim(value #>> '{}'), case key when 'name' then 40 when 'color' then 20 else 200 end))), '{}'::jsonb) into erlaubt
    from jsonb_each(p_fields) where key in ('name', 'color', 'photo') and jsonb_typeof(value) = 'string';
  if erlaubt->>'name' = '' then erlaubt := erlaubt - 'name'; end if;
  -- Nur selbst hochgeladene Fotos, sonst käme man über das Profil an fremde Bilder
  if coalesce(erlaubt->>'photo', '') <> '' and not exists (
      select 1 from storage.objects where bucket_id = 'photos' and name = erlaubt->>'photo' and owner_id = auth.uid()::text) then
    raise exception 'not your photo' using errcode = '42501';
  end if;
  insert into public.profiles(user_id) values (auth.uid()) on conflict (user_id) do nothing;
  update public.profiles set name = coalesce(erlaubt->>'name', name), photo = coalesce(erlaubt->>'photo', photo), color = coalesce(erlaubt->>'color', color), updated_at = now()
    where user_id = auth.uid();
  update public.docs set data = data || erlaubt, updated_at = now() where col = 'members' and data->>'userId' = auth.uid()::text;
end $$;

-- Konto löschen: vorher aus allen Gruppen lösen
create or replace function public.delete_account()
returns void language plpgsql security definer set search_path = public as $$
declare h uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  for h in select household_id from public.memberships where user_id = auth.uid() loop
    perform public.unlink_user(h, auth.uid());
  end loop;
  delete from auth.users where id = auth.uid();
end $$;

-- Mitteilungen gehören zum Konto, nicht zu einer einzelnen Gruppe
alter table public.push_subscriptions alter column household_id drop not null;
alter table public.push_subscriptions drop constraint if exists push_subscriptions_household_id_fkey;
alter table public.push_subscriptions add constraint push_subscriptions_household_id_fkey
  foreign key (household_id) references public.households(id) on delete set null;
create index if not exists push_user_idx on public.push_subscriptions(user_id);
drop policy if exists "push_own" on public.push_subscriptions;
create policy "push_own" on public.push_subscriptions for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Mitgliedschaft, Einladungscode und Verwaltung ändern sich nur über die Funktionen
drop policy if exists "mem_leave" on public.memberships;
revoke insert, update, delete on public.memberships from authenticated;
revoke insert, update, delete on public.households  from authenticated;
grant update (name, settings) on public.households to authenticated;

drop function if exists public.create_household(text);
drop function if exists public.join_household(text);

do $$ declare f text; begin
  foreach f in array array['link_me(uuid,text,text)', 'unlink_user(uuid,uuid)', 'group_by_code(text)', 'protect_members()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['create_group(text,text)', 'preview_group(text)', 'my_invites()', 'drop_invite(uuid)', 'join_group(text,text,text)', 'ensure_me(uuid,text,text)', 'leave_group(uuid,uuid)',
      'delete_group(uuid)', 'deleted_groups()', 'restore_group(uuid)', 'reset_code(uuid)', 'set_profile(uuid,jsonb)', 'delete_account()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

-- Die Funktion cleanup löscht abgelaufene Gruppen samt Fotos
grant select, delete on public.households to service_role;
grant select on public.profiles to service_role;

-- ---------------------------------------------------------------------------
-- Wöchentliche Sicherung: Es kommt nur dazu, was neu oder geändert ist
-- ---------------------------------------------------------------------------
-- Schützt vor versehentlich gelöschten oder falsch geänderten Einträgen. Lesen kann das niemand über die App.
create table if not exists public.doc_backups (
  household_id uuid not null references public.households(id) on delete cascade,
  col          text not null,
  id           text not null,
  saved_at     timestamptz not null default now(),
  ended_at     timestamptz, -- ab dieser Sicherung gab es den Eintrag so nicht mehr
  data         jsonb not null,
  primary key (household_id, col, id, saved_at)
);
alter table public.doc_backups enable row level security;
revoke all on public.doc_backups from anon, authenticated;

-- @returns wie viele Einträge neu gesichert wurden
create or replace function public.make_backup()
returns int language plpgsql security definer set search_path = public as $$
declare neu int;
begin
  update public.doc_backups b set ended_at = now() where ended_at is null
    and not exists (select 1 from public.docs d where (d.household_id, d.col, d.id) = (b.household_id, b.col, b.id) and d.data = b.data);
  insert into public.doc_backups(household_id, col, id, data)
    select household_id, col, id, data from public.docs d
    where not exists (select 1 from public.doc_backups b where (b.household_id, b.col, b.id) = (d.household_id, d.col, d.id) and b.ended_at is null);
  get diagnostics neu = row_count;
  delete from public.doc_backups where ended_at < now() - interval '90 days';
  insert into public.app_secrets(name, value) values ('backup_at', to_jsonb(now())) on conflict (name) do update set value = excluded.value;
  return neu;
end $$;

-- Gelöschte Einträge zurückholen, nur hier im SQL Editor. Vorhandene Einträge bleiben, wie sie sind. Beispiel:
--   select public.restore_entries((select id from public.households where name = 'Familie'), '2026-12-20');
-- p_at: Stand von wann; p_ids: nur bestimmte Einträge
create or replace function public.restore_entries(p_household uuid, p_at timestamptz default now(), p_ids text[] default null)
returns int language plpgsql security definer set search_path = public as $$
declare zurueck int;
begin
  insert into public.docs(household_id, col, id, data)
    select household_id, col, id, data from public.doc_backups
    where household_id = p_household and saved_at <= p_at and (ended_at is null or ended_at > p_at) and (p_ids is null or id = any(p_ids))
    on conflict (household_id, col, id) do nothing;
  get diagnostics zurueck = row_count;
  return zurueck;
end $$;
revoke all on function public.make_backup() from public, anon, authenticated;
revoke all on function public.restore_entries(uuid, timestamptz, text[]) from public, anon, authenticated;

-- Nachts aufräumen: Nachrichten ohne Ausgabe und gelöschte Gruppen nach 7 Tagen. Fotos kann nur die Funktion cleanup löschen, darum ruft
-- die Datenbank sie auf, aber nur, wenn etwas fällig ist. Einmal einrichten, mit der eigenen Projekt-Adresse:
--   select public.schedule_cleanup('https://DEIN-PROJEKT.supabase.co');
create or replace function public.call_cleanup()
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Nachrichten zu gelöschten Ausgaben; ein Tag Abstand, damit „Rückgängig“ sie noch vorfindet
  delete from public.docs c where c.col = 'comments' and c.updated_at < now() - interval '1 day'
    and not exists (select 1 from public.docs e where (e.household_id, e.col, e.id) = (c.household_id, 'expenses', c.data->>'expense'));
  if not exists (select 1 from public.households where delete_after < now()) then return; end if;
  perform net.http_post(url := value->>'url', body := '{}'::jsonb, timeout_milliseconds := 60000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cleanup-key', value->>'key')) from public.app_secrets where name = 'cleanup';
end $$;
create or replace function public.schedule_cleanup(p_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.app_secrets(name, value) values ('cleanup',
      jsonb_build_object('url', rtrim(p_url, '/') || '/functions/v1/cleanup', 'key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
    on conflict (name) do update set value = excluded.value;
  perform cron.schedule('familienkasse-aufraeumen', '41 2 * * *', 'select public.call_cleanup()');
end $$;
revoke all on function public.call_cleanup() from public, anon, authenticated;
revoke all on function public.schedule_cleanup(text) from public, anon, authenticated;

-- Abrechnungstag der Gruppe (settings.settleDay: 1 bis 31, 31 = Monatsende): Wer hat heute noch etwas offen?
-- Rechnet wie js/settle.js: Zahlungen aus einer Abrechnung zählen zu ihrem Zeitraum (settles), nicht zum Tag der Zahlung.
create or replace function public.due_settlements(p_day date default (now() at time zone 'Europe/Berlin')::date)
returns table(user_id uuid, group_name text, until date, open_cents bigint) language sql stable security definer set search_path = public as $$
  with due as (
    select h.id, h.name, case when h.settings->>'settleDay' = '31' then p_day else date_trunc('month', p_day)::date - 1 end as until
    from public.households h
    where h.delete_after is null and (h.settings->>'settleDay' = extract(day from p_day)::int::text
      -- Gibt es den Tag in diesem Monat nicht, gilt der letzte. 31 heißt immer Monatsende.
      or extract(day from p_day + 1) = 1 and h.settings->>'settleDay' in ('29', '30', '31') and h.settings->>'settleDay' > extract(day from p_day)::int::text)
  ), entries as (
    select due.id, due.until::text as until, d.col, d.data, coalesce(d.data->>'settles', d.data->>'date') as day, coalesce(d.data->>'createdAt', '') collate "C" as moment,
      d.col = 'payments' and d.data->>'settles' is null and d.data->>'kind' is distinct from 'income' as plain
    from due join public.docs d on d.household_id = due.id and d.col in ('expenses', 'payments')
  ), moves as (
    select e.*, m.person, m.cents from entries e cross join lateral (
      select e.data->>'paidBy' as person, (e.data->>'amount')::numeric as cents where e.col = 'expenses'
      union all select s.key, -(s.value #>> '{}')::numeric from jsonb_each(coalesce(e.data->'shares', '{}')) s where e.col = 'expenses'
      union all select e.data->>'from', (e.data->>'amount')::numeric where e.col = 'payments'
      union all select e.data->>'to', -(e.data->>'amount')::numeric where e.col = 'payments') m
  ), quits as ( -- als nach einer Zahlung zuletzt alle quitt waren: Alles, was da schon eingetragen war, ist erledigt
    select p.id, max(p.moment) as moment from (select distinct id, moment from entries where col = 'payments') p
    where not exists (select 1 from moves m where m.id = p.id and m.moment <= p.moment group by m.person having sum(m.cents) <> 0)
    group by p.id
  ), sums as ( -- later: schon ohne Abrechnung nachgezahlt, tilgt zuerst alte Schulden
    select m.id, m.person, coalesce(sum(m.cents) filter (where m.day <= m.until), 0) as cents, coalesce(sum(m.cents) filter (where m.plain and m.day > m.until), 0) as later
    from moves m left join quits q on q.id = m.id where q.moment is null or m.moment > q.moment group by m.id, m.person
  )
  select ms.user_id, due.name, due.until, o.cents::bigint
  from due join sums s on s.id = due.id
    cross join lateral (select case when s.cents < 0 then least(0, s.cents + greatest(s.later, 0)) else greatest(0, s.cents + least(s.later, 0)) end as cents) o
    join public.docs m on m.household_id = due.id and m.col = 'members' and m.id = s.person
    join public.memberships ms on ms.household_id = due.id and ms.user_id::text = m.data->>'userId'
  where o.cents <> 0;
$$;
-- Abends erinnern, aber nur, wenn etwas offen ist. Verschickt wird mit der Funktion notify. Einmal einrichten:
--   select public.schedule_reminders('https://DEIN-PROJEKT.supabase.co');
create or replace function public.call_reminders()
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.due_settlements()) then return; end if;
  perform net.http_post(url := value->>'url', body := '{}'::jsonb, timeout_milliseconds := 60000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-reminder-key', value->>'key')) from public.app_secrets where name = 'reminders';
end $$;
create or replace function public.schedule_reminders(p_url text)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.app_secrets(name, value) values ('reminders',
      jsonb_build_object('url', rtrim(p_url, '/') || '/functions/v1/notify', 'key', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
    on conflict (name) do update set value = excluded.value;
  perform cron.schedule('familienkasse-abrechnung', '7 16 * * *', 'select public.call_reminders()');
end $$;
revoke all on function public.due_settlements(date) from public, anon, authenticated;
revoke all on function public.call_reminders() from public, anon, authenticated;
revoke all on function public.schedule_reminders(text) from public, anon, authenticated;
grant execute on function public.due_settlements(date) to service_role;

-- Jeden Sonntag früh
do $$ begin
  create extension if not exists pg_net with schema extensions;
  create extension if not exists pg_cron;
  perform cron.schedule('familienkasse-sicherung', '23 2 * * 0', 'select public.make_backup()');
exception when others then raise warning 'Die wöchentliche Sicherung konnte nicht eingeplant werden: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- Einsteins Chat: zählt nur, wie oft jemand am Tag die KI fragt. Fragen und Antworten werden nicht gespeichert.
-- ---------------------------------------------------------------------------
create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null default (now() at time zone 'utc')::date,
  calls   integer not null default 0,
  primary key (user_id, day)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Darf die angemeldete Person noch fragen? Nur wer in einer Gruppe ist, höchstens 120 Aufrufe am Tag.
-- Eine Frage braucht meist zwei bis drei. Der Tag beginnt um 0 Uhr UTC, wie das Kontingent des Anbieters.
create or replace function public.may_ask()
returns boolean language plpgsql security definer set search_path = public as $$
declare n integer; today date := (now() at time zone 'utc')::date;
begin
  if auth.uid() is null or not exists (select 1 from public.memberships m join public.households g on g.id = m.household_id
    where m.user_id = auth.uid() and g.delete_after is null) then return false; end if;
  delete from public.ai_usage where user_id = auth.uid() and day < today;
  insert into public.ai_usage as u (user_id, day, calls) values (auth.uid(), today, 1)
    on conflict (user_id, day) do update set calls = u.calls + 1 returning u.calls into n;
  return n <= 120;
end $$;
revoke all on function public.may_ask() from public, anon;
grant execute on function public.may_ask() to authenticated;

-- ---------------------------------------------------------------------------
-- Admin-Dashboard: Auslastung der App, nur Zahlen, nie Inhalte
-- ---------------------------------------------------------------------------
-- Wer Admin ist, hängt am Konto und nicht an der E-Mail-Adresse: Adressen werden bei der
-- Registrierung nicht bestätigt. Eintragen geht nur hier in der Datenbank, einmalig:
--   insert into public.admins select id from auth.users where email = 'DEINE ADRESSE';
create table if not exists public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;
grant select on public.admins to service_role; -- für die Funktion reset-link

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'dbBytes',     (select sum(pg_catalog.pg_database_size(oid)) from pg_catalog.pg_database),
    'fileBytes',   (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects),
    'fileBytes30', (select coalesce(sum((metadata->>'size')::bigint), 0) from storage.objects where created_at > now() - interval '30 days'),
    'files',       (select count(*) from storage.objects),
    'users',       (select count(*) from auth.users),
    'admins',      (select count(*) from public.admins),
    'active30',    (select count(distinct user_id) from auth.sessions where greatest(created_at, updated_at, refreshed_at at time zone 'utc') > now() - interval '30 days'),
    'groups',      (select count(*) from public.households where delete_after is null),
    'overdue',     (select count(*) from public.households where delete_after < now() - interval '2 days'),
    'backupAt',    (select value from public.app_secrets where name = 'backup_at'),
    'entries',     (select count(*) from public.docs where col in ('expenses', 'payments')),
    'devices',     (select count(*) from public.push_subscriptions),
    'reports',     (select count(*) from public.feedback where kind <> 'crash' and status in ('open', 'working')),
    'crashes7',    (select count(*) from public.feedback where kind = 'crash' and created_at > now() - interval '7 days'));
end $$;
revoke all on function public.is_admin()    from public, anon;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.is_admin()    to authenticated;
grant execute on function public.admin_stats() to authenticated;

-- Dieser Schlüssel gehört in die Umgebung des Claude-Wächters (Variable WATCH_KEY)
select value #>> '{}' as watch_key from public.app_secrets where name = 'watch_key';
