#!/usr/bin/env bash
set -euo pipefail

runner_mode="${RUNNER_MODE:-scale-set}"
install_git="${INSTALL_GIT:-false}"
cleanup_before="${CLEANUP_BEFORE:-false}"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

require_cmd() {
  local cmd="$1"
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Required command '${cmd}' is not available on this runner" >&2
    exit 1
  fi
}

wait_for_certs() {
  local cert_dir=/certs/client
  local deadline=$((SECONDS + 120))

  echo "Waiting for Docker TLS certs in ${cert_dir}"
  while true; do
    if [[ -f "${cert_dir}/ca.pem" && -f "${cert_dir}/cert.pem" && -f "${cert_dir}/key.pem" ]]; then
      echo "TLS certs are present"
      return 0
    fi
    if (( SECONDS >= deadline )); then
      echo "Timed out waiting for Docker TLS certs in ${cert_dir}" >&2
      ls -la "${cert_dir}" >&2 || true
      return 1
    fi
    sleep 1
  done
}

wait_for_docker() {
  local deadline=$((SECONDS + 120))

  echo "Waiting for Docker daemon to accept connections"
  while true; do
    if docker info >/dev/null 2>&1; then
      docker info
      return 0
    fi
    if (( SECONDS >= deadline )); then
      echo "Timed out waiting for Docker daemon" >&2
      docker info >&2 || true
      return 1
    fi
    sleep 1
  done
}

echo "Preparing CI runner in ${runner_mode} mode"

if [[ "$runner_mode" == "vm" ]]; then
  require_cmd git
  require_cmd docker
  if ! docker compose version >/dev/null 2>&1; then
    echo "Docker Compose v2 plugin is required on VM runners" >&2
    exit 1
  fi
  docker compose version
else
  if [[ "$install_git" == "true" ]]; then
    sudo apt update && sudo apt install -y git
  fi
  wait_for_certs
fi

wait_for_docker

if [[ "$runner_mode" == "vm" ]]; then
  bash "${script_dir}/start-dind.sh"
fi
