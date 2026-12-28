#!/usr/bin/env bash
# Start a per-job Docker-in-Docker daemon on persistent VM runners.
# Nested jobs keep Postgres/Redis/app ports inside the daemon, so concurrent
# jobs on the same machine do not collide on host ports.
set -euo pipefail

dind_image="${DIND_IMAGE:-docker:27-dind}"
workspace="${GITHUB_WORKSPACE:-}"
runner_name="${RUNNER_NAME:-vm}"
run_id="${GITHUB_RUN_ID:-local}"
job_name="${GITHUB_JOB:-job}"
runner_temp="${RUNNER_TEMP:-/tmp}"

if [[ -z "$workspace" ]]; then
  echo "GITHUB_WORKSPACE is required to start DinD" >&2
  exit 1
fi

sanitize() {
  printf '%s' "$1" | tr -c 'A-Za-z0-9_.-' '-'
}

remove_owned_dind_containers() {
  local stale
  local stale_ids

  stale_ids="$(docker ps -aq --filter "label=condo.ci.runner=${runner_name}")"
  while IFS= read -r stale; do
    if [[ -n "$stale" ]]; then
      docker rm -fv "$stale"
    fi
  done <<< "$stale_ids"
}

container_name="condo-ci-dind-$(sanitize "$runner_name")-$(sanitize "$run_id")-$(sanitize "$job_name")"
certs_dir="${runner_temp}/condo-ci-dind-certs-$(sanitize "$run_id")-$(sanitize "$job_name")"

echo "Removing leftover DinD containers for runner ${runner_name}"
remove_owned_dind_containers

mkdir -p "$certs_dir"
chmod 700 "$certs_dir"

echo "Pulling DinD image ${dind_image}"
docker pull "$dind_image"

echo "Starting DinD container ${container_name}"
docker run -d --privileged \
  --name "$container_name" \
  --label "condo.ci.runner=${runner_name}" \
  --label "condo.ci.run=${run_id}" \
  --label "condo.ci.job=${job_name}" \
  -e DOCKER_TLS_CERTDIR=/certs \
  -v "${workspace}:${workspace}" \
  -v "${certs_dir}:/certs/client" \
  -p "127.0.0.1::2376" \
  "$dind_image"

if [[ -n "${GITHUB_ENV:-}" ]]; then
  echo "CI_DIND_CONTAINER=${container_name}" >> "$GITHUB_ENV"
fi
export CI_DIND_CONTAINER="$container_name"

host_port=""
if ! port_output="$(docker port "$container_name" 2376/tcp)"; then
  echo "Failed to read allocated DinD host port for ${container_name}" >&2
  docker rm -fv "$container_name" >/dev/null 2>&1 || true
  exit 1
fi
host_port="$(printf '%s\n' "$port_output" | awk -F: '{print $NF; exit}')"
if [[ -z "$host_port" ]]; then
  echo "Failed to read allocated DinD host port for ${container_name}" >&2
  docker rm -fv "$container_name" >/dev/null 2>&1 || true
  exit 1
fi
echo "DinD daemon published on 127.0.0.1:${host_port}"

deadline=$((SECONDS + 120))
until DOCKER_HOST="tcp://127.0.0.1:${host_port}" DOCKER_TLS_VERIFY=1 DOCKER_CERT_PATH="$certs_dir" docker info >/dev/null 2>&1; do
  if (( SECONDS >= deadline )); then
    echo "Timed out waiting for DinD daemon ${container_name}" >&2
    docker logs "$container_name" >&2 || true
    docker rm -fv "$container_name" >/dev/null 2>&1 || true
    exit 1
  fi
  sleep 1
done

DOCKER_HOST="tcp://127.0.0.1:${host_port}" DOCKER_TLS_VERIFY=1 DOCKER_CERT_PATH="$certs_dir" docker info

if [[ -n "${GITHUB_ENV:-}" ]]; then
  {
    echo "DOCKER_HOST=tcp://127.0.0.1:${host_port}"
    echo "DOCKER_TLS_VERIFY=1"
    echo "DOCKER_CERT_PATH=${certs_dir}"
  } >> "$GITHUB_ENV"
fi

export DOCKER_HOST="tcp://127.0.0.1:${host_port}"
export DOCKER_TLS_VERIFY=1
export DOCKER_CERT_PATH="$certs_dir"
