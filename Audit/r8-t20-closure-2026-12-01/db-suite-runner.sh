#!/bin/bash
cd /Users/yzydalshmry/Desktop/BRIGHTAI
export PATH=/opt/homebrew/opt/postgresql@18/bin:$PATH LC_ALL=en_US.UTF-8
H=127.0.0.1; P=55432
unset DATABASE_URL DATABASE_URL_UNPOOLED AIGAS_STAGING_DATABASE_URL_UNPOOLED
export AIGAS_REQUIRE_DB_TESTS=true
PSQL="psql postgresql://postgres@$H:$P/postgres -At"
for f in $(grep -rl "localDatabaseUrl" tests/*.test.mjs); do
  vars=$(grep -oE "localDatabaseUrl\('[A-Z0-9_]+'\)" $f | sed "s/localDatabaseUrl('//; s/')//" | sort -u)
  dbs=()
  for v in $vars; do
    base=${v%_DATABASE_URL}; base=${base%_TEST}; db=$(echo "$base" | tr 'A-Z' 'a-z')_test
    dbs+=("$db"); export "$v=postgresql://postgres@$H:$P/$db"
  done
  for d in "${dbs[@]}"; do dropdb -h $H -p $P -U postgres --if-exists "$d" >/dev/null 2>&1; done
  $PSQL -c "drop role if exists secure_chat_fixture_login;" >/dev/null 2>&1
  $PSQL -c "drop role if exists secure_chat_t16_login;" >/dev/null 2>&1
  $PSQL -c "drop role if exists aigas_runtime;" >/dev/null 2>&1
  for d in "${dbs[@]}"; do createdb -h $H -p $P -U postgres "$d"; done
  out=$(node --test --test-reporter=spec "$f" 2>&1)
  p=$(echo "$out" | grep -E "^ℹ pass" | awk '{print $3}')
  fl=$(echo "$out" | grep -E "^ℹ fail" | awk '{print $3}')
  echo "$f|${p:-0}|${fl:-0}"
done
