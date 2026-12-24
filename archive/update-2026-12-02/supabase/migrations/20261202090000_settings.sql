-- =====================================================================
-- 001 · SETTINGS REGISTRY
-- Every tunable constant in the platform lives here so the admin panel
-- can change it without a deploy. Nothing in later migrations may
-- hard-code a business number; it must call am_setting_*().
-- =====================================================================

create schema if not exists am;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- types
do $$ begin
  create type am.setting_type as enum ('int','decimal','bool','text','enum','json');
exception when duplicate_object then null; end $$;

do $$ begin
  create type am.scope_type as enum ('global','university','course','user');
exception when duplicate_object then null; end $$;

-- ------------------------------------------------------------ registry
create table if not exists am.settings (
  key              text primary key,
  category         text        not null,
  label            text        not null,
  description      text,
  value_type       am.setting_type not null,
  default_value    jsonb       not null,
  min_value        numeric,
  max_value        numeric,
  enum_options     jsonb,
  unit             text,
  scopable         boolean     not null default false,  -- may be overridden per university/course/user
  is_dangerous     boolean     not null default false,  -- admin UI shows a confirm step
  sort_order       int         not null default 100,
  created_at       timestamptz not null default now()
);

comment on table am.settings is
  'Catalogue of every admin-changeable constant. Rows are seeded by migration; the admin panel edits values, never this catalogue.';

-- ------------------------------------------------------------- values
create table if not exists am.setting_values (
  id            uuid primary key default gen_random_uuid(),
  key           text not null references am.settings(key) on delete cascade,
  scope         am.scope_type not null default 'global',
  scope_id      uuid,
  value         jsonb not null,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  constraint setting_scope_id_matches
    check ((scope = 'global' and scope_id is null) or (scope <> 'global' and scope_id is not null))
);

create unique index if not exists setting_values_global_uniq
  on am.setting_values(key) where scope = 'global';
create unique index if not exists setting_values_scoped_uniq
  on am.setting_values(key, scope, scope_id) where scope <> 'global';

-- ------------------------------------------------------------ history
create table if not exists am.setting_history (
  id          bigserial primary key,
  key         text not null,
  scope       am.scope_type not null,
  scope_id    uuid,
  old_value   jsonb,
  new_value   jsonb not null,
  changed_by  uuid,
  reason      text,
  changed_at  timestamptz not null default now()
);

-- ================================================== validation trigger
create or replace function am.fn_validate_setting()
returns trigger language plpgsql as $$
declare
  s am.settings%rowtype;
  n numeric;
begin
  select * into s from am.settings where key = new.key;
  if not found then
    raise exception 'unknown setting key: %', new.key using errcode = '22023';
  end if;

  if s.scopable = false and new.scope <> 'global' then
    raise exception 'setting % is not scopable', new.key using errcode = '22023';
  end if;

  case s.value_type
    when 'int' then
      if jsonb_typeof(new.value) <> 'number' then
        raise exception '% must be a number', new.key using errcode = '22023';
      end if;
      n := (new.value #>> '{}')::numeric;
      if n <> trunc(n) then
        raise exception '% must be a whole number', new.key using errcode = '22023';
      end if;
    when 'decimal' then
      if jsonb_typeof(new.value) <> 'number' then
        raise exception '% must be a number', new.key using errcode = '22023';
      end if;
      n := (new.value #>> '{}')::numeric;
    when 'bool' then
      if jsonb_typeof(new.value) <> 'boolean' then
        raise exception '% must be true or false', new.key using errcode = '22023';
      end if;
    when 'text' then
      if jsonb_typeof(new.value) <> 'string' then
        raise exception '% must be a string', new.key using errcode = '22023';
      end if;
    when 'enum' then
      if not (s.enum_options @> jsonb_build_array(new.value)) then
        raise exception '% must be one of %', new.key, s.enum_options using errcode = '22023';
      end if;
    when 'json' then
      null;
  end case;

  if n is not null then
    if s.min_value is not null and n < s.min_value then
      raise exception '% must be >= %', new.key, s.min_value using errcode = '22023';
    end if;
    if s.max_value is not null and n > s.max_value then
      raise exception '% must be <= %', new.key, s.max_value using errcode = '22023';
    end if;
  end if;

  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_validate_setting on am.setting_values;
create trigger trg_validate_setting
  before insert or update on am.setting_values
  for each row execute function am.fn_validate_setting();

-- ===================================================== history trigger
create or replace function am.fn_log_setting_change()
returns trigger language plpgsql as $$
begin
  insert into am.setting_history(key, scope, scope_id, old_value, new_value, changed_by)
  values (new.key, new.scope, new.scope_id,
          case when tg_op = 'UPDATE' then old.value else null end,
          new.value, new.updated_by);
  return new;
end $$;

drop trigger if exists trg_log_setting_change on am.setting_values;
create trigger trg_log_setting_change
  after insert or update on am.setting_values
  for each row execute function am.fn_log_setting_change();

-- ============================================== resolution (most specific wins)
create or replace function am.setting(
  p_key           text,
  p_university_id uuid default null,
  p_course_id     uuid default null,
  p_user_id       uuid default null
) returns jsonb language sql stable as $$
  select coalesce(
    (select v.value from am.setting_values v
      where v.key = p_key and v.scope = 'user'       and v.scope_id = p_user_id),
    (select v.value from am.setting_values v
      where v.key = p_key and v.scope = 'course'     and v.scope_id = p_course_id),
    (select v.value from am.setting_values v
      where v.key = p_key and v.scope = 'university' and v.scope_id = p_university_id),
    (select v.value from am.setting_values v
      where v.key = p_key and v.scope = 'global'),
    (select s.default_value from am.settings s where s.key = p_key)
  )
$$;

create or replace function am.setting_int(text, uuid default null, uuid default null, uuid default null)
returns bigint language sql stable as $$ select (am.setting($1,$2,$3,$4) #>> '{}')::bigint $$;

create or replace function am.setting_num(text, uuid default null, uuid default null, uuid default null)
returns numeric language sql stable as $$ select (am.setting($1,$2,$3,$4) #>> '{}')::numeric $$;

create or replace function am.setting_bool(text, uuid default null, uuid default null, uuid default null)
returns boolean language sql stable as $$ select (am.setting($1,$2,$3,$4) #>> '{}')::boolean $$;

create or replace function am.setting_text(text, uuid default null, uuid default null, uuid default null)
returns text language sql stable as $$ select am.setting($1,$2,$3,$4) #>> '{}' $$;

-- =============================================== admin write entry point
create or replace function am.set_setting(
  p_key    text,
  p_value  jsonb,
  p_scope  am.scope_type default 'global',
  p_scope_id uuid default null,
  p_actor  uuid default null,
  p_reason text default null
) returns jsonb language plpgsql security definer set search_path = am, public as $$
begin
  update am.setting_values
     set value = p_value, updated_by = p_actor
   where key = p_key and scope = p_scope
     and (scope_id is not distinct from p_scope_id);

  if not found then
    insert into am.setting_values(key, scope, scope_id, value, updated_by)
    values (p_key, p_scope, p_scope_id, p_value, p_actor);
  end if;

  if p_reason is not null then
    update am.setting_history set reason = p_reason
     where id = (select max(id) from am.setting_history
                  where key = p_key and scope = p_scope
                    and (scope_id is not distinct from p_scope_id));
  end if;

  return am.setting(p_key,
    case when p_scope = 'university' then p_scope_id end,
    case when p_scope = 'course'     then p_scope_id end,
    case when p_scope = 'user'       then p_scope_id end);
end $$;

-- =============================================== reset to default
create or replace function am.reset_setting(
  p_key text, p_scope am.scope_type default 'global', p_scope_id uuid default null
) returns void language sql security definer set search_path = am, public as $$
  delete from am.setting_values
   where key = p_key and scope = p_scope
     and (scope_id is not distinct from p_scope_id)
$$;
