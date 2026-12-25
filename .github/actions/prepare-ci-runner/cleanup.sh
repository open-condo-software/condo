#!/usr/bin/env bash
set -euo pipefail

unset DOCKER_HOST DOCKER_TLS_VERIFY DOCKER_CERT_PATH || true

if ! command -v docker >/dev/null 2>&1; then
  echo "docker is not available; skipping CI cleanup"
  exit 0
fi

if [[ -n "${CI_DIND_CONTAINER:-}" ]]; then
  echo "Removing DinD container ${CI_DIND_CONTAINER}"
  docker rm -fv "$CI_DIND_CONTAINER" >/dev/null 2>&1 || true
  exit 0
fi

runner_key="$(printf '%s' "${RUNNER_NAME:-}" | tr -c 'A-Za-z0-9_.-' '-')"
if [[ -n "$runner_key" ]]; then
  echo "Removing leftover DinD containers for runner ${RUNNER_NAME}"
  while IFS= read -r stale; do
    if [[ -n "$stale" ]]; then
      docker rm -fv "$stale" >/dev/null 2>&1 || true
    fi
  done < <(docker ps -aq --filter "name=condo-ci-dind-${runner_key}-")
fi
