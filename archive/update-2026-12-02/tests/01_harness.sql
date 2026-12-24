create schema if not exists t;
drop table if exists t.results;
create table t.results(n serial, name text, ok boolean, detail text);

create or replace function t.ok(p_name text, p_cond boolean, p_detail text default '')
returns void language sql as $$
  insert into t.results(name, ok, detail) values (p_name, coalesce(p_cond,false), p_detail)
$$;

create or replace function t.eq(p_name text, p_got anyelement, p_want anyelement)
returns void language sql as $$
  insert into t.results(name, ok, detail)
  values (p_name, p_got is not distinct from p_want,
          'got ' || coalesce(p_got::text,'NULL') || ', want ' || coalesce(p_want::text,'NULL'))
$$;

-- asserts that a statement fails, optionally matching a message fragment
create or replace function t.raises(p_name text, p_sql text, p_match text default null)
returns void language plpgsql as $$
declare m text;
begin
  execute p_sql;
  insert into t.results(name, ok, detail) values (p_name, false, 'expected an error, none raised');
exception when others then
  m := sqlerrm;
  insert into t.results(name, ok, detail)
  values (p_name, p_match is null or m ilike '%'||p_match||'%', m);
end $$;

create or replace function t.report() returns table(summary text) language plpgsql as $$
declare p int; f int;
begin
  select count(*) filter (where ok), count(*) filter (where not ok) into p, f from t.results;
  return query select repeat('=',70);
  return query select format('  %s passed, %s failed, %s total', p, f, p+f);
  return query select repeat('=',70);
  if f > 0 then
    return query select format('FAIL #%s  %s', n, name) || E'\n          ' || coalesce(detail,'')
                   from t.results where not ok order by n;
  end if;
end $$;
