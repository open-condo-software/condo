#!/usr/bin/env bash
# Tear down the per-job DinD daemon on persistent VM runners.
# Do not touch host ports or sibling jobs: each CI job owns its own daemon.
set -euo pipefail

unset DOCKER_HOST DOCKER_TLS_VERIFY DOCKER_CERT_PATH || true

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not available; cannot retire DinD resources" >&2
  exit 1
fi

remove_container() {
  local container="$1"
  local attempt

  if ! docker inspect "$container" >/dev/null 2>&1; then
    echo "DinD container ${container} is already absent"
    return 0
  fi

  for attempt in 1 2 3; do
    echo "Removing DinD container ${container} (attempt ${attempt}/3)"
    if docker rm -fv "$container"; then
      if ! docker inspect "$container" >/dev/null 2>&1; then
        return 0
      fi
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
while IFS= read -r stale; do
  if [[ -n "$stale" ]]; then
    remove_container "$stale"
  fi
done < <(docker ps -aq --filter "label=condo.ci.runner=${RUNNER_NAME}")
