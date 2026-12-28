#!/usr/bin/env bash
# Tear down the per-job DinD daemon on persistent VM runners.
# Do not touch host ports or sibling jobs: each CI job owns its own daemon.
set -euo pipefail

unset DOCKER_HOST DOCKER_TLS_VERIFY DOCKER_CERT_PATH || true

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not available; cannot retire DinD resources" >&2
  exit 1
fi

inspect_container() {
  local container="$1"
  local output
  local status=0

  if output="$(docker inspect "$container" 2>&1)"; then
    status=0
  else
    status=$?
  fi

  if [[ $status -eq 0 ]]; then
    return 0
  fi

  # Docker 29 prints "error: no such object" and "[]"; older CLIs use
  # "No such object" / "No such container". Match both after a failed inspect.
  local normalized_output
  normalized_output="$(printf '%s' "$output" | tr '[:upper:]' '[:lower:]')"
  if [[ "$normalized_output" == *"no such object"* || "$normalized_output" == *"no such container"* || "$normalized_output" == "[]" ]]; then
    return 1
  fi

  echo "Failed to inspect DinD container ${container}: ${output}" >&2
  return 2
}

remove_container() {
  local container="$1"
  local attempt
  local inspect_status=0

  if inspect_container "$container"; then
    inspect_status=0
  else
    inspect_status=$?
  fi

  if [[ $inspect_status -eq 1 ]]; then
    echo "DinD container ${container} is already absent"
    return 0
  fi
  if [[ $inspect_status -ne 0 ]]; then
    return 1
  fi

  for attempt in 1 2 3; do
    echo "Removing DinD container ${container} (attempt ${attempt}/3)"
    docker rm -fv "$container" || true

    if inspect_container "$container"; then
      inspect_status=0
    else
      inspect_status=$?
    fi

    if [[ $inspect_status -eq 1 ]]; then
      return 0
    fi
    if [[ $inspect_status -ne 0 ]]; then
      return 1
    fi
    sleep 2
  done

  echo "Failed to retire DinD container ${container}" >&2
  return 1
}

if [[ -n "${CI_BUILDX_CONTEXT:-}" ]]; then
  echo "Removing Buildx context ${CI_BUILDX_CONTEXT}"
  docker context rm -f "$CI_BUILDX_CONTEXT" >/dev/null 2>&1 || true
fi

if [[ -n "${CI_DIND_CONTAINER:-}" ]]; then
  remove_container "$CI_DIND_CONTAINER"
  exit 0
fi

if [[ -z "${RUNNER_NAME:-}" ]]; then
  echo "RUNNER_NAME is required to find leftover DinD containers" >&2
  exit 1
fi

echo "Removing leftover DinD containers for runner ${RUNNER_NAME}"
stale_ids="$(docker ps -aq --filter "label=condo.ci.runner=${RUNNER_NAME}")"
while IFS= read -r stale; do
  if [[ -n "$stale" ]]; then
    remove_container "$stale"
  fi
done <<< "$stale_ids"
