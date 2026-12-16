#!/usr/bin/env bash
# Apply all migrations to a throwaway Postgres and run the SQL tests in supabase/tests.
# Needs Postgres 15+ binaries (initdb, pg_ctl, psql). Usage: scripts/db-test.sh [--keep]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}"
export PATH="$PGBIN:$PATH"
TMP="$(mktemp -d)"
AS=()
PORT="${PGPORT_TEST:-54329}"
export PGHOST="$TMP" PGPORT="$PORT" PGUSER=postgres PGDATABASE=postgres

cleanup() {
  if [[ "${1:-}" != "--keep" ]]; then
    "${AS[@]}" pg_ctl -D "$TMP/data" -m immediate stop >/dev/null 2>&1 || true
    rm -rf "$TMP"
  else
    echo "Kept database: PGHOST=$TMP PGPORT=$PORT PGUSER=postgres"
  fi
}
trap 'cleanup "${KEEP:-}"' EXIT
[[ "${1:-}" == "--keep" ]] && KEEP=--keep

# Postgres won't run as root: use the postgres OS user when we are root (e.g. containers).
AS=()
if [[ "$(id -u)" == "0" ]]; then chown postgres "$TMP"; AS=(runuser -u postgres --); fi
"${AS[@]}" initdb -D "$TMP/data" -U postgres -A trust --no-locale -E UTF8 >/dev/null
"${AS[@]}" pg_ctl -D "$TMP/data" -o "-k $TMP -p $PORT -c listen_addresses=''" -l "$TMP/log" -w start >/dev/null

run() { psql -X -q -v ON_ERROR_STOP=1 --set=SHOW_CONTEXT=never -f "$1" 2>&1; }
# Each test file runs in its own transaction and is rolled back, so files are independent.
run_test() { psql -X -q -v ON_ERROR_STOP=1 --set=SHOW_CONTEXT=never -c 'begin' -f "$1" -c 'rollback' 2>&1; }

run "$ROOT/supabase/tests/00_supabase_shim.sql" >/dev/null
for f in "$ROOT"/supabase/migrations/*.sql; do
  echo "migrate $(basename "$f")"
  run "$f" >/dev/null
done
run "$ROOT/supabase/tests/01_test_helpers.sql" >/dev/null

fail=0
for f in "$ROOT"/supabase/tests/[1-9]*_*.test.sql; do
  echo "test    $(basename "$f")"
  if out="$(run_test "$f")"; then
    echo "$out" | grep -c '^psql.*NOTICE:  ok - ' | xargs printf '        %s assertions passed\n'
  else
    echo "$out" | grep -v 'NOTICE:  ok - ' | sed 's/^/        /'
    fail=1
  fi
done

if [[ -n "${DB_DUMP_TYPES:-}" ]]; then
  node "$ROOT/scripts/gen-db-types.mjs" > "$ROOT/packages/api/src/database.types.ts"
  (cd "$ROOT" && pnpm exec prettier --log-level warn --write packages/api/src/database.types.ts)
  echo "wrote packages/api/src/database.types.ts"
fi
exit $fail
