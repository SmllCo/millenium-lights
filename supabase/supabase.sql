-- Millennium Lights — Supabase setup
-- Run this whole file once in your Supabase project: SQL Editor → New query → paste → Run.
-- Visitors never touch the tables directly. Everything goes through the functions below,
-- which validate input, rate-limit, moderate and only ever return public fields.

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;   -- similar-message check

create table if not exists public.lights (
  id          text primary key check (id ~ '^[a-z0-9]{6,16}$'),
  color       text not null check (color in ('blue', 'white')),
  name        text not null default '' check (char_length(name) <= 40),
  country     text not null check (country ~ '^[A-Z]{2}$'),
  city        text not null default '' check (char_length(city) <= 60),
  since       int  check (since between 1993 and 2100),
  msg         text not null check (char_length(msg) between 2 and 500),
  lon         double precision not null check (lon between -180 and 180),
  lat         double precision not null check (lat between -90 and 90),
  status      text not null default 'pending' check (status in ('published', 'pending', 'hidden')),
  token_hash  text not null,          -- SHA-256 of the private removal key (the key itself stays on the fan's device)
  ip_hash     text,                   -- salted hash, only used for rate limiting
  reports     int  not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists lights_status_idx  on public.lights (status, created_at);
create index if not exists lights_country_idx on public.lights (country, created_at) where status = 'published';
create index if not exists lights_ip_idx      on public.lights (ip_hash, created_at);

create table if not exists public.reports (
  id         bigserial primary key,
  light_id   text references public.lights (id) on delete cascade,
  ip_hash    text,
  created_at timestamptz not null default now()
);

alter table public.lights  enable row level security;
alter table public.reports enable row level security;
-- No policies on purpose: the public API key cannot read or write these tables directly.
revoke all on public.lights, public.reports from anon, authenticated;

-- Salted hash of the visitor's IP (change the salt to any long random text).
create or replace function public._ip_hash() returns text
language sql stable security definer set search_path = public, extensions as $$
  select encode(digest(
    coalesce(split_part(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ',', 1), 'unknown')
    || 'CHANGE-ME-millennium-lights-salt', 'sha256'), 'hex')
$$;

-- Light a lightstick. Called only by the "light" Edge Function (never directly from browsers),
-- which checks the bot test and passes salted hashes of the visitor's connection and device.
-- Returns: 'published' | 'pending' (waits for a moderator) | 'already_lit' | 'rate_limited' | 'duplicate' | 'similar'.
alter table public.lights add column if not exists device_hash text;
create index if not exists lights_device_idx on public.lights (device_hash);
create index if not exists lights_msg_idx on public.lights (lower(msg), created_at);

drop function if exists public.light_stick(text, text, text, text, text, int, text, double precision, double precision, text);
-- ---------- Banned visitors ----------
-- Anonymous hashes (connection and/or device) that may no longer light lightsticks. To ban whoever lit a
-- given lightstick (and hide it):
--   insert into public.banned (hash, kind, reason, light_id)
--   select ip_hash, 'ip', 'abusive message', id from lights where id = '<id>'
--   union all select device_hash, 'device', 'abusive message', id from lights where id = '<id>' and device_hash is not null
--   on conflict do nothing;
--   update lights set status = 'hidden' where id = '<id>';
-- To lift a ban: delete from public.banned where light_id = '<id>';
create table if not exists public.banned (
  hash       text primary key,
  kind       text not null check (kind in ('ip', 'device')),
  reason     text,
  light_id   text,
  created_at timestamptz not null default now()
);
alter table public.banned enable row level security;
revoke all on public.banned from anon, authenticated;

create or replace function public.light_stick(
  p_id text, p_color text, p_name text, p_country text, p_city text, p_since int,
  p_msg text, p_lon double precision, p_lat double precision, p_token text,
  p_ip_hash text, p_device_hash text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_city text := trim(coalesce(p_city, ''));
  v_msg  text := trim(coalesce(p_msg, ''));
  v_txt text;
  v_status text;
begin
  -- every field is required
  if char_length(v_name) < 1 or char_length(v_name) > 40 then raise exception 'name required'; end if;
  if char_length(v_city) < 1 or char_length(v_city) > 60 then raise exception 'city required'; end if;
  if p_since is null or p_since < 1993 or p_since > extract(year from now())::int then raise exception 'fan since required'; end if;
  if char_length(v_msg) < 2 or char_length(v_msg) > 500 then raise exception 'message required'; end if;
  if char_length(coalesce(p_token, '')) < 16 then raise exception 'invalid token'; end if;
  if coalesce(p_ip_hash, '') = '' or coalesce(p_device_hash, '') = '' then raise exception 'missing visitor hashes'; end if;

  -- banned visitors: they're told their lightstick awaits moderation, but nothing is saved
  -- (so they don't simply try again from somewhere else)
  if exists (select 1 from banned where hash in (p_ip_hash, p_device_hash)) then return 'pending'; end if;

  -- one lightstick per person: one per device (anonymous random id kept in the browser) …
  if exists (select 1 from lights where device_hash = p_device_hash) then return 'already_lit'; end if;
  -- … at most 3 a day per connection (leaves room for a family sharing Wi-Fi) …
  if (select count(*) from lights where ip_hash = p_ip_hash and created_at > now() - interval '24 hours') >= 3 then
    return 'rate_limited';
  end if;
  -- … and the same message can't be posted again within 30 days
  if exists (select 1 from lights where lower(msg) = lower(v_msg) and created_at > now() - interval '30 days') then
    return 'duplicate';
  end if;
  -- … nor a near-copy from the same city this week (someone re-lighting to "edit" their message from
  -- another phone or browser). Two signals: a long message that is mostly the same text, or a related
  -- name (Dinu / Dinushi) with a fairly similar message. Short common messages ("Please come to
  -- Portugal") only count when the names are related, so different fans can still say the same thing.
  if exists (
    select 1 from lights l
    where l.country = p_country and lower(l.city) = lower(v_city)
      and l.created_at > now() - interval '7 days'
      and (
        (char_length(l.msg) >= 60 and char_length(v_msg) >= 60 and similarity(lower(l.msg), lower(v_msg)) >= 0.55)
        or (
          char_length(split_part(lower(l.name), ' ', 1)) >= 3 and char_length(split_part(lower(v_name), ' ', 1)) >= 3
          and (starts_with(split_part(lower(l.name), ' ', 1), left(split_part(lower(v_name), ' ', 1), 4))
            or starts_with(split_part(lower(v_name), ' ', 1), left(split_part(lower(l.name), ' ', 1), 4)))
          and similarity(lower(l.msg), lower(v_msg)) >= 0.35
        )
      )
  ) then
    return 'similar';
  end if;

  v_txt := lower(v_msg || ' ' || v_name || ' ' || v_city);
  -- Links, e-mail addresses, phone numbers and flagged words wait for a moderator.
  -- To moderate every message before it appears, replace 'published' below with 'pending'.
  v_status := case
    when v_txt ~ '(https?://|www\.|[a-z0-9-]+\.(com|net|org|io|ru|xyz|ly|me|co)\M|@[a-z0-9-]+\.[a-z])'
      or v_txt ~ '\d[\d\s().-]{8,}\d'
      or v_txt ~ '\m(fuck|shit|cunt|bitch|whore|slut|nigg|fag|retard|rape|kys|kill yourself|nazi)'
    then 'pending' else 'published' end;

  insert into lights (id, color, name, country, city, since, msg, lon, lat, status, token_hash, ip_hash, device_hash)
  values (p_id, p_color, v_name, p_country, v_city, p_since, v_msg,
          round(p_lon::numeric, 4), round(p_lat::numeric, 4), v_status, encode(digest(p_token, 'sha256'), 'hex'), p_ip_hash, p_device_hash);
  return v_status;
end $$;

-- Every published light as a compact list: [id, color, lon, lat, country, lit-at ms]
-- Coordinates are rounded to 4 decimals (about 11 m; lights are already spread ~600 m inside their city),
-- which makes the list about a third smaller.
create or replace function public.light_points() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_array(id, case when color = 'white' then 'w' else 'b' end,
         round(lon::numeric, 4), round(lat::numeric, 4), country,
         (extract(epoch from created_at) * 1000)::bigint) order by created_at), '[]'::json)
  from lights where status = 'published'
$$;


-- Details for published lights; only the status for others (pending / hidden).
create or replace function public.lights_by_id(p_ids text[]) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(case when status = 'published' then json_build_object(
           'id', id, 'color', color, 'name', name, 'country', country, 'city', city, 'since', since, 'msg', msg,
           'lon', lon, 'lat', lat, 'status', status, 'at', (extract(epoch from created_at) * 1000)::bigint)
         else json_build_object('id', id, 'status', status) end), '[]'::json)
  from lights where id = any (p_ids[1:100])
$$;

-- The 80 most recent published lights in a country.
create or replace function public.lights_in_country(p_country text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select id, color, name, country, city, since, msg, lon, lat, status, (extract(epoch from created_at) * 1000)::bigint as at
    from lights where status = 'published' and country = p_country
    order by created_at desc limit 80) x
$$;

-- Remove a lightstick with its private key (kept only on the fan's device).
create or replace function public.remove_light(p_id text, p_token text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from lights where id = p_id and token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex');
  return found;
end $$;

-- Report a message. One report per connection per light; 5 reports send it back to moderation.
create or replace function public.report_light(p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ip text := public._ip_hash();
begin
  if exists (select 1 from reports where light_id = p_id and ip_hash = v_ip) then return; end if;
  insert into reports (light_id, ip_hash) values (p_id, v_ip);
  update lights set reports = reports + 1,
                    status = case when reports + 1 >= 5 and status = 'published' then 'pending' else status end
  where id = p_id;
end $$;

revoke execute on function public._ip_hash() from public, anon, authenticated;
-- light_stick is for the Edge Function (service role) only.
revoke execute on function public.light_stick(text, text, text, text, text, int, text, double precision, double precision, text, text, text) from public, anon, authenticated;
grant execute on function public.light_stick(text, text, text, text, text, int, text, double precision, double precision, text, text, text) to service_role;
grant execute on function public.light_points(), public.lights_by_id(text[]), public.lights_in_country(text),
                          public.remove_light(text, text), public.report_light(text)
  to anon, authenticated;

-- Moderation: Table Editor → lights → filter status = pending → set status to 'published' (approve) or 'hidden'.
-- Reported messages: sort lights by "reports".

-- ---------- Contact form ----------
-- Rate-limit log for the "contact" Edge Function (only the server's service role can use it).
create table if not exists public.contact_log (
  id         bigserial primary key,
  ip_hash    text not null,
  created_at timestamptz not null default now()
);
create index if not exists contact_log_ip_idx on public.contact_log (ip_hash, created_at);
create index if not exists contact_log_time_idx on public.contact_log (created_at);
alter table public.contact_log enable row level security;
revoke all on public.contact_log from anon, authenticated;
-- The "contact" Edge Function reads and writes this table directly with the service role
-- (counting recent messages for rate limiting, then logging the new one). Without these grants it
-- answers {"ok":false,"error":"server"}. Nothing else is granted: no UPDATE/DELETE, and browsers still have no access.
grant select, insert on table public.contact_log to service_role;
grant usage on sequence public.contact_log_id_seq to service_role;

-- ---------- Explore: latest lightsticks (accessible list view) ----------
create or replace function public.recent_lights() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x), '[]'::json) from (
    select id, color, name, country, city, since, msg, lon, lat, status, (extract(epoch from created_at) * 1000)::bigint as at
    from lights where status = 'published'
    order by created_at desc limit 20) x
$$;
grant execute on function public.recent_lights() to anon, authenticated;

-- ---------- Milestones (1,000 · 5,000 · … · 1,000,000 published lightsticks) ----------
-- Thresholds live in one table: to add a milestone later, insert a row (e.g. insert into
-- public.milestone_thresholds values (2000000);). A milestone is recorded once, by the database,
-- in the same transaction that publishes the lightstick which reaches it — every way of
-- publishing (the light function, approving in the Table Editor, SQL) goes through one trigger.
-- Only 'published' lightsticks count; pending, hidden and removed ones never do.

alter table public.lights add column if not exists published_at timestamptz;   -- when it first joined the map
update public.lights set published_at = created_at where status = 'published' and published_at is null;
create index if not exists lights_pub_idx on public.lights (published_at, id) where status = 'published';

create table if not exists public.milestone_thresholds (threshold int primary key check (threshold > 0));
insert into public.milestone_thresholds (threshold)
values (1000), (5000), (10000), (25000), (50000), (100000), (250000), (500000), (1000000)
on conflict do nothing;

create table if not exists public.milestones (
  id               bigserial primary key,
  threshold        int not null unique references public.milestone_thresholds (threshold),
  achieved_at      timestamptz not null,           -- server time the threshold was reached (authoritative)
  celebrate_until  timestamptz not null,           -- achieved_at + 48 hours
  light_id         text references public.lights (id) on delete set null,   -- the lightstick that reached it
  created_at       timestamptz not null default now()
);
alter table public.milestone_thresholds enable row level security;
alter table public.milestones enable row level security;
revoke all on public.milestone_thresholds, public.milestones from anon, authenticated;

-- Records every threshold that the published count has reached and that has no record yet.
-- p_trigger_id: the lightstick being published right now (null = catch-up when this file is installed).
create or replace function public._record_milestones(p_trigger_id text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_count int;
  v_t int;
  v_light text;
  v_at timestamptz;
begin
  -- One milestone check at a time across all sessions. Lightsticks published in parallel wait here
  -- for a moment, and each then counts what is committed (plus its own row), so a threshold is
  -- crossed by exactly one of them.
  perform pg_advisory_xact_lock(7240311000);
  select count(*) into v_count from lights where status = 'published';
  for v_t in
    select t.threshold from milestone_thresholds t
    where t.threshold <= v_count and not exists (select 1 from milestones m where m.threshold = t.threshold)
    order by t.threshold
  loop
    if p_trigger_id is not null and v_count = v_t then
      v_light := p_trigger_id;               -- the usual case: this lightstick is the one that reached it
      v_at := clock_timestamp();
    else
      -- several thresholds at once (bulk approval) or the install-time catch-up:
      -- the Nth lightstick in publication order (ties broken by id, so it is deterministic)
      select id, published_at into v_light, v_at from lights
      where status = 'published' order by published_at, id offset v_t - 1 limit 1;
      if p_trigger_id is not null then v_at := clock_timestamp(); end if;
    end if;
    insert into milestones (threshold, achieved_at, celebrate_until, light_id)
    values (v_t, v_at, v_at + interval '48 hours', v_light)
    on conflict (threshold) do nothing;
  end loop;
end $$;
revoke execute on function public._record_milestones(text) from public, anon, authenticated;

-- Stamp the publication time the first time a lightstick becomes published.
create or replace function public._lights_stamp_published() returns trigger
language plpgsql as $$
begin
  if new.status = 'published' and new.published_at is null then new.published_at := clock_timestamp(); end if;
  return new;
end $$;
drop trigger if exists lights_stamp_published on public.lights;
create trigger lights_stamp_published before insert or update of status on public.lights
  for each row execute function public._lights_stamp_published();

create or replace function public._lights_check_milestones() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public._record_milestones(new.id);
  return null;
end $$;
drop trigger if exists lights_check_milestones on public.lights;
create trigger lights_check_milestones after insert or update of status on public.lights
  for each row when (new.status = 'published') execute function public._lights_check_milestones();

-- Catch-up: if the site already passed a threshold before this was installed, record it now with
-- the lightstick that really reached it and its real publication time (the 48 hours start then).
do $$ begin perform public._record_milestones(null); end $$;

-- Public: achieved milestones only (no lightstick IDs) plus the server's clock, so every visitor's
-- 48-hour window is measured on the same clock.
create or replace function public.milestones_public() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'now', (extract(epoch from now()) * 1000)::bigint,
    'list', coalesce((select json_agg(json_build_object(
        'threshold', threshold,
        'at', (extract(epoch from achieved_at) * 1000)::bigint,
        'until', (extract(epoch from celebrate_until) * 1000)::bigint) order by threshold)
      from milestones), '[]'::json))
$$;

-- Private: which milestones did my lightsticks reach? Needs each lightstick's private key
-- (kept only on the fan's device), so nobody else can find out who lit a milestone light.
create or replace function public.my_milestones(p_ids text[], p_tokens text[]) returns json
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(json_agg(json_build_object('threshold', m.threshold, 'id', l.id) order by m.threshold), '[]'::json)
  from unnest(p_ids[1:20], p_tokens[1:20]) as k(id, token)
  join lights l on l.id = k.id and l.status = 'published'
             and l.token_hash = encode(digest(coalesce(k.token, ''), 'sha256'), 'hex')
  join milestones m on m.light_id = l.id
$$;

grant execute on function public.milestones_public(), public.my_milestones(text[], text[]) to anon, authenticated;

-- ---------- Editing a lightstick ----------
-- The fan who lit a lightstick can change its name, city (and position) and message with the private key
-- kept on their device — the same key that lets them remove it. Country and color stay as lit.
-- The same rules as lighting apply: all fields required, no copy of someone else's message, and links,
-- e-mail addresses, phone numbers or flagged words send it back to moderation.
alter table public.lights add column if not exists edited_at timestamptz;
alter table public.lights add column if not exists edits int not null default 0;

create or replace function public.edit_light(
  p_id text, p_token text, p_name text, p_city text, p_msg text, p_lon double precision, p_lat double precision)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare
  r lights%rowtype;
  v_name text := trim(coalesce(p_name, ''));
  v_city text := trim(coalesce(p_city, ''));
  v_msg  text := trim(coalesce(p_msg, ''));
  v_txt  text;
  v_status text;
begin
  select * into r from lights
  where id = p_id and token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;
  if not found then return 'not_found'; end if;           -- wrong key or no such lightstick (indistinguishable on purpose)
  if r.status = 'hidden' then return 'hidden'; end if;     -- moderated out: can't be edited back in
  if r.edits >= 30 then return 'too_many'; end if;
  if char_length(v_name) not between 1 and 40 or char_length(v_city) not between 1 and 60
     or char_length(v_msg) not between 2 and 500
     or p_lon is null or p_lat is null or p_lon not between -180 and 180 or p_lat not between -90 and 90 then
    return 'invalid';
  end if;
  if exists (select 1 from lights where id <> p_id and lower(msg) = lower(v_msg) and created_at > now() - interval '30 days') then
    return 'duplicate';
  end if;

  v_txt := lower(v_msg || ' ' || v_name || ' ' || v_city);
  v_status := case
    when v_txt ~ '(https?://|www\.|[a-z0-9-]+\.(com|net|org|io|ru|xyz|ly|me|co)\M|@[a-z0-9-]+\.[a-z])'
      or v_txt ~ '\d[\d\s().-]{8,}\d'
      or v_txt ~ '\m(fuck|shit|cunt|bitch|whore|slut|nigg|fag|retard|rape|kys|kill yourself|nazi)'
    then 'pending' else r.status end;

  update lights set name = v_name, city = v_city, msg = v_msg,
                    lon = round(p_lon::numeric, 4), lat = round(p_lat::numeric, 4),
                    status = v_status, edited_at = now(), edits = edits + 1
  where id = p_id;
  return v_status;   -- 'published' | 'pending'
end $$;
revoke execute on function public.edit_light(text, text, text, text, text, double precision, double precision) from public;
grant execute on function public.edit_light(text, text, text, text, text, double precision, double precision) to anon, authenticated;

-- ---------- Light updates for the map (needs published_at and edited_at, added above) ----------
-- Only the lights that appeared or changed (lit, approved or edited) in the last few minutes.
-- The map polls this small list instead of downloading every light again.
create or replace function public.light_points_recent(p_minutes int default 15) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_array(id, case when color = 'white' then 'w' else 'b' end,
         round(lon::numeric, 4), round(lat::numeric, 4), country,
         (extract(epoch from created_at) * 1000)::bigint) order by created_at), '[]'::json)
  from lights
  where status = 'published'
    and greatest(created_at, coalesce(published_at, created_at), coalesce(edited_at, created_at))
        > now() - make_interval(mins => least(greatest(coalesce(p_minutes, 15), 1), 60))
$$;
grant execute on function public.light_points_recent(int) to anon, authenticated;
