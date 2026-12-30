#!/usr/bin/env bash
# Runs the database checks on a throwaway local Postgres 16. Never point this at Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
B=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d); chmod 777 "$D"
RUN=""; [ "$(id -u)" = 0 ] && RUN="runuser -u postgres --"
$RUN "$B/initdb" -D "$D/db" -U postgres -A trust >/dev/null
$RUN "$B/pg_ctl" -D "$D/db" -o "-p 55432 -k $D -c listen_addresses=''" -w -l "$D/log" start >/dev/null
trap '$RUN "$B/pg_ctl" -D "$D/db" -m immediate stop >/dev/null' EXIT
P="psql -X -q -v ON_ERROR_STOP=1 -h $D -p 55432 -U postgres"
$P -f tests/00_stub_schema.sql
$P -c "alter table course_requests rename column course_id to x"
$P -f supabase/migrations/20261228090000_class_money_community.sql 2>&1 | grep -o "STOPPED.*" || true
echo "Tables added after the stop: $($P -At -c "select count(*) from pg_tables where tablename='money_plans'")"
$P -c "alter table course_requests rename column x to course_id"
$P -f supabase/migrations/20261228090000_class_money_community.sql 2>&1 | grep -v NOTICE || true
$P -f supabase/migrations/20261228090000_class_money_community.sql >/dev/null 2>&1 && echo "Migration can run twice safely"
$P -t -o /dev/null -f tests/01_money_and_access.sql 2>&1 || true
$P -c "select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.r"
$P -At -c "select 'FAIL: '||what from t.r where not ok"
$P -At -f supabase/live-check.sql | head -c 60 >/dev/null && echo "live-check.sql runs"
# two withdrawals at the same instant
$P -c "delete from withdrawals; update payout_accounts set changed_at=now()-interval '3 days'" 
T=$($P -At -c "select id from profiles where full_name='Tutor Tanvir'")
for i in 1 2 3 4 5; do $P -c "set test.uid='$T'; set role authenticated; select request_withdrawal(1500)" >/dev/null 2>&1 & done; wait || true
echo "Five withdrawals at once created: $($P -At -c 'select count(*) from withdrawals')"
$P -At -f supabase/undo.sql 2>&1 | grep UNDONE
# a project that refuses the storage step must still install
$P -c "create database nostore" && Q="psql -X -q -v ON_ERROR_STOP=1 -h $D -p 55432 -U postgres -d nostore"
sed '/^create role/d; /storage/d' tests/00_stub_schema.sql | $Q
echo "Without file storage: $($Q -At -f supabase/migrations/20261228090000_class_money_community.sql 2>/dev/null | tail -1 | cut -c1-60)"
