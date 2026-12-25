#!/usr/bin/env bash
# Resolve a Compose v2 command. The VMs have both:
# - docker compose  -> Compose v2 plugin
# - docker-compose  -> legacy Compose v1, which cannot parse this repo's compose file

compose() {
  if docker compose version >/dev/null 2>&1; then
    docker compose "$@"
    return
  fi

  if command -v docker-compose >/dev/null 2>&1; then
    local version
    version="$(docker-compose version 2>/dev/null || true)"
    if [[ "$version" == *"Docker Compose version"* || "$version" == *"version v2"* || "$version" == *"version 2."* ]]; then
      docker-compose "$@"
      return
    fi
  fi

  echo "Docker Compose v2 is required" >&2
  return 1
}
