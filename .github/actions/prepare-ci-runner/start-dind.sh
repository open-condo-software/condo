#!/usr/bin/env bash
set -euo pipefail

dind_image="${DIND_IMAGE:-docker:27-dind}"
workspace="${GITHUB_WORKSPACE:-}"
runner_name="${RUNNER_NAME:-vm}"
run_id="${GITHUB_RUN_ID:-local}"
job_name="${GITHUB_JOB:-job}"

if [[ -z "$workspace" ]]; then
  echo "GITHUB_WORKSPACE is required to start DinD" >&2
  exit 1
fi

sanitize() {
  printf '%s' "$1" | tr -c 'A-Za-z0-9_.-' '-'
}

pick_free_port() {
  if command -v python3 >/dev/null 2>&1; then
    python3 - <<'PY'
import socket
sock = socket.socket()
sock.bind(("127.0.0.1", 0))
print(sock.getsockname()[1])
sock.close()
PY
    return
  fi

  local port
  for port in $(seq 23750 23999); do
    if ! (echo >/dev/tcp/127.0.0.1/"$port") >/dev/null 2>&1; then
      echo "$port"
      return
    fi
  done

  echo "Unable to find a free localhost port for DinD" >&2
  return 1
}

runner_key="$(sanitize "$runner_name")"
container_name="condo-ci-dind-${runner_key}-$(sanitize "$run_id")-$(sanitize "$job_name")"
host_port="$(pick_free_port)"

echo "Removing leftover DinD containers for runner ${runner_name}"
while IFS= read -r stale; do
  if [[ -n "$stale" ]]; then
    docker rm -fv "$stale" >/dev/null 2>&1 || true
  fi
done < <(docker ps -aq --filter "name=condo-ci-dind-${runner_key}-")

echo "Pulling DinD image ${dind_image}"
docker pull "$dind_image"

echo "Starting DinD container ${container_name} on 127.0.0.1:${host_port}"
docker run -d --privileged \
  --name "$container_name" \
  -e DOCKER_TLS_CERTDIR="" \
  -v "${workspace}:${workspace}" \
  -p "127.0.0.1:${host_port}:2375" \
  "$dind_image" \
  --host=tcp://0.0.0.0:2375

deadline=$((SECONDS + 120))
until DOCKER_HOST="tcp://127.0.0.1:${host_port}" docker info >/dev/null 2>&1; do
  if (( SECONDS >= deadline )); then
    echo "Timed out waiting for DinD daemon ${container_name}" >&2
    docker logs "$container_name" >&2 || true
    docker rm -fv "$container_name" >/dev/null 2>&1 || true
    exit 1
  fi
  sleep 1
done

DOCKER_HOST="tcp://127.0.0.1:${host_port}" docker info

if [[ -n "${GITHUB_ENV:-}" ]]; then
  {
    echo "DOCKER_HOST=tcp://127.0.0.1:${host_port}"
    echo "CI_DIND_CONTAINER=${container_name}"
  } >> "$GITHUB_ENV"
fi

export DOCKER_HOST="tcp://127.0.0.1:${host_port}"
export CI_DIND_CONTAINER="$container_name"
