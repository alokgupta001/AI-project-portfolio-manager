#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

readonly data=/var/ppm
readonly private_dir="$data/private"
declare -a application_pids=()
postgres_pid=""
redis_pid=""

fail() {
    printf 'Enterprise PPM startup: %s\n' "$*" >&2
    exit 1
}

stop_children() {
    trap - EXIT TERM INT
    if (( ${#application_pids[@]} )); then
        kill -TERM "${application_pids[@]}" 2>/dev/null || true
        wait "${application_pids[@]}" 2>/dev/null || true
    fi
    if [[ -n "$redis_pid" ]]; then
        kill -TERM "$redis_pid" 2>/dev/null || true
        wait "$redis_pid" 2>/dev/null || true
    fi
    if [[ -n "$postgres_pid" ]]; then
        kill -INT "$postgres_pid" 2>/dev/null || true
        wait "$postgres_pid" 2>/dev/null || true
    fi
}
trap stop_children EXIT
trap 'exit 0' TERM
trap 'exit 130' INT

await_service() {
    local label=$1 pid=$2
    shift 2
    local deadline=$((SECONDS + 90))
    until "$@" >/dev/null 2>&1; do
        kill -0 "$pid" 2>/dev/null || fail "$label stopped during startup. Check the container logs."
        (( SECONDS < deadline )) || fail "$label did not become ready before the startup deadline."
        sleep 1
    done
}

secret() {
    local name=$1 file="$private_dir/$1" temporary
    if [[ ! -s "$file" ]]; then
        temporary=$(mktemp "$private_dir/.secret.XXXXXX")
        if [[ "$name" == jwt && -n "${PPM_JWT_SECRET:-}" ]]; then
            printf '%s\n' "$PPM_JWT_SECRET" > "$temporary"
        else
            /app/.venv/bin/python -c "import secrets; print(secrets.token_hex(32))" > "$temporary"
        fi
        mv "$temporary" "$file"
    fi
    cat "$file"
}

install -d -m 0755 "$data"
exec 9>"$data/.instance.lock"
flock -n 9 || fail "This persistent volume is already open in another application container."
install -d -m 0700 "$private_dir"
install -d -m 0700 -o postgres -g postgres "$PGDATA"
install -d -m 0700 -o ppm -g ppm "$PPM_STORAGE_ROOT" "$data/redis" "$data/worker"
install -d -m 0750 -o clamav -g clamav "$data/clamav"
if [[ -s "$PGDATA/PG_VERSION" ]]; then
    for name in owner app postgres jwt; do
        [[ -s "$private_dir/$name" ]] || fail "Existing database secrets are incomplete. Restore this volume from its private backup."
    done
fi
owner_password=$(secret owner)
app_password=$(secret app)
postgres_password=$(secret postgres)
readonly owner_password app_password postgres_password
export PPM_JWT_SECRET
PPM_JWT_SECRET=$(secret jwt)
export PPM_DATABASE_URL="postgresql+asyncpg://ppm_app:$app_password@127.0.0.1:5432/ppm_demo"
readonly migration_url="postgresql+asyncpg://ppm_owner:$owner_password@127.0.0.1:5432/ppm_demo"

(
    export POSTGRES_DB=ppm_local
    export POSTGRES_INITDB_ARGS="--auth-local=peer --auth-host=scram-sha-256"
    export POSTGRES_PASSWORD="$postgres_password" PPM_OWNER_PASSWORD="$owner_password" PPM_APP_PASSWORD="$app_password"
    exec docker-entrypoint.sh postgres -c listen_addresses=127.0.0.1
) &
postgres_pid=$!
gosu ppm redis-server --bind 127.0.0.1 --protected-mode yes --appendonly yes --dir "$data/redis" &
redis_pid=$!
await_service PostgreSQL "$postgres_pid" pg_isready -h 127.0.0.1 -U ppm_owner -d ppm_demo
await_service Redis "$redis_pid" redis-cli ping

# Keep the owner URL in migration and seed subprocesses only.
(
    export PPM_MIGRATION_DATABASE_URL="$migration_url"
    gosu ppm alembic upgrade "${PPM_RELEASE_SCHEMA_TARGET:-0020_guided_cloud_timeout}"
    if [[ "${PPM_SUBMISSION_DEMO:-0}" == 1 ]]; then
        gosu ppm python scripts/seed_walkthrough.py --submission
    fi
)

if [[ "${PPM_SUBMISSION_CLAMAV:-0}" == 1 ]]; then
    cat > /tmp/submission-clamd.conf <<'CLAMD'
Foreground yes
TCPSocket 3310
TCPAddr 127.0.0.1
DatabaseDirectory /var/ppm/clamav
LogTime yes
CLAMD
    chown root:clamav /tmp/submission-clamd.conf
    chmod 0640 /tmp/submission-clamd.conf
    gosu clamav clamd --config-file=/tmp/submission-clamd.conf &
    scanner_pid=$!
    application_pids+=("$scanner_pid")
    await_service ClamAV "$scanner_pid" bash -c 'printf "nPING\n" > /dev/tcp/127.0.0.1/3310'
    export PPM_DOCUMENT_SCANNER_HOST=127.0.0.1 PPM_DOCUMENT_SCANNER_PORT=3310
fi

gosu ppm uvicorn ppm_api.main:app --host 127.0.0.1 --port 8000 --no-access-log &
api_pid=$!
application_pids+=("$api_pid")
await_service API "$api_pid" curl -fsS --max-time 3 http://127.0.0.1:8000/api/v1/health/ready
gosu ppm celery -A ppm_worker.app:celery_app worker --loglevel=WARNING --concurrency=2 --hostname=foundation@%h &
application_pids+=("$!")
gosu ppm celery -A ppm_worker.app:celery_app beat --loglevel=WARNING --schedule="$data/worker/celerybeat" &
application_pids+=("$!")
gosu ppmweb env -i \
    PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    HOME=/tmp \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    API_ORIGIN="${API_ORIGIN:-http://127.0.0.1:8000}" \
    PPM_WEB_ORIGIN="${PPM_WEB_ORIGIN:-http://localhost:3109}" \
    /usr/local/bin/node node_modules/next/dist/bin/next start apps/web --hostname 0.0.0.0 --port 3000 &
application_pids+=("$!")

set +e
wait -n "$postgres_pid" "$redis_pid" "${application_pids[@]}"
status=$?
set -e
printf 'An Enterprise PPM service exited (status %s). Stopping remaining services.\n' "$status" >&2
if (( status == 0 )); then
    exit 1
fi
exit "$status"

