#!/usr/bin/env bash
# Tests schema.sql on a throwaway local Postgres (15 or newer).
# Usage: supabase/tests/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
dir="$(mktemp -d)"
port="${PG_PORT:-54329}"
run() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$*"; else bash -c "$*"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$dir"
cleanup() { run "'$bin/pg_ctl' -D '$dir/data' stop -m fast >/dev/null 2>&1 || true"; rm -rf "$dir"; }
trap cleanup EXIT
run "'$bin/initdb' -D '$dir/data' -A trust -U postgres >/dev/null"
run "'$bin/pg_ctl' -D '$dir/data' -o '-p $port -k $dir' -l '$dir/log' start -w >/dev/null"
psql=("$bin/psql" -h "$dir" -p "$port" -U postgres -v ON_ERROR_STOP=1 -q)
"${psql[@]}" -c 'create database keke' postgres
"${psql[@]}" -f "$here/fake_supabase.sql" keke
"${psql[@]}" -f "$here/../schema.sql" keke
"${psql[@]}" -f "$here/../schema.sql" keke   # running it twice must be safe
"${psql[@]}" -f "$here/access_rules.sql" keke
