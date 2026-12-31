#!/usr/bin/env bash
# Makes a throwaway Postgres database for Sentinel's tests and loads migrations/neon into it, exactly as Neon gets them.
# Never point this at Neon: it drops and recreates the database it is given.
# By default it uses a local Postgres on 127.0.0.1:5433. With Docker and no local server, it starts one:
#   docker run -d --name sentinel-test-pg -p 5433:5432 -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
set -euo pipefail
cd "$(dirname "$0")/.."
ADMIN_URL="${SENTINEL_TEST_ADMIN_URL:-postgres://postgres@127.0.0.1:5433/postgres}"
DB=sentinel_test

case "$ADMIN_URL" in *neon.tech*) echo "refusing: this script is for a local test database only" >&2; exit 1 ;; esac

psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q <<SQL
DROP DATABASE IF EXISTS $DB WITH (FORCE);
CREATE DATABASE $DB;
DO \$\$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sentinel_worker') THEN
		-- A test-only login, local to this throwaway server. The real one is made in Neon by you (0002_worker_login.sql).
		CREATE ROLE sentinel_worker LOGIN PASSWORD 'tests-only-local';
	END IF;
END \$\$;
SQL
TEST_URL="${ADMIN_URL%/*}/$DB"
for f in migrations/neon/*.sql; do
	psql "$TEST_URL" -v ON_ERROR_STOP=1 -q -f "$f"
	echo "applied $f"
done
