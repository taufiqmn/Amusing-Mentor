-- READ ONLY. Lists the structure of your live database: tables, security rules,
-- functions and triggers. It reads no student, tutor or payment records.
-- Supabase > SQL Editor > paste > Run > copy the single result cell.
select jsonb_pretty(jsonb_build_object(
 'columns',  (select jsonb_agg(concat_ws(' ', table_name, column_name, udt_name, case is_nullable when 'NO' then 'required' end) order by table_name, ordinal_position) from information_schema.columns where table_schema = 'public'),
 'rls',      (select jsonb_object_agg(c.relname, c.relrowsecurity) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
 'policies', (select jsonb_agg(jsonb_build_object('t', schemaname || '.' || tablename, 'name', policyname, 'cmd', cmd, 'roles', roles::text, 'using', qual, 'check', with_check)) from pg_policies where schemaname in ('public','storage')),
 'grants',   (select jsonb_agg(concat_ws(' ', grantee, privilege_type, table_name)) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon','authenticated')),
 'triggers', (select jsonb_agg(pg_get_triggerdef(t.oid)) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname in ('public','auth') and not t.tgisinternal),
 'functions',(select jsonb_agg(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e'))
)) as copy_this;
