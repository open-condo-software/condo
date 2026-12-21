# syntax=docker/dockerfile:1.7
# Single Dockerfile for CI tests and Werf deploy.
#   runtime-base → toolchain → installer → builder → runtime

ARG REGISTRY=docker.io

FROM ${REGISTRY}/python:3.14-slim-bookworm AS python
FROM ${REGISTRY}/node:24-bookworm-slim AS node

# Python slim + Node. Compilers stay out of the final image.
FROM ${REGISTRY}/python:3.14-slim-bookworm AS runtime-base

COPY --from=node /usr/local/ /usr/local/
COPY --from=node /opt/ /opt/

ENV LANG=C.UTF-8 \
	NEXT_TELEMETRY_DISABLED=1 \
	TURBO_TELEMETRY_DISABLED=1 \
	PIP_DISABLE_PIP_VERSION_CHECK=1 \
	PIP_NO_CACHE_DIR=1

# App user, jemalloc, git/procps, Django and psycopg2 for kmigrator.
# psycopg2-binary 2.9.10 has no Python 3.14 wheel, so compile it and drop gcc.
RUN set -ex \
	&& groupadd -r app --gid=999 \
	&& useradd --system --create-home --home /app --gid 999 --uid=999 --shell /bin/bash app \
	&& rm -f /usr/local/bin/docker-entrypoint.sh \
	&& apt-get update \
	&& apt-get install -y --no-install-recommends \
		ca-certificates \
		curl \
		git \
		libjemalloc2 \
		libpq5 \
		libstdc++6 \
		procps \
	&& apt-get install -y --no-install-recommends \
		build-essential \
		libpq-dev \
	&& python --version \
	&& pip --version \
	&& node --version \
	&& yarn --version \
	&& python3 -m pip install --no-cache-dir 'psycopg2-binary==2.9.10' 'Django==5.2' \
	&& apt-get purge -y --auto-remove build-essential libpq-dev \
	&& rm -rf /var/lib/apt/lists/* \
	&& echo "OK"

# Compilers for yarn install / native addons.
FROM runtime-base AS toolchain

RUN set -ex \
	&& apt-get update \
	&& apt-get install -y --no-install-recommends \
		build-essential \
		libpq-dev \
	&& rm -rf /var/lib/apt/lists/*

# -----------------------------------------------------------------------------
# CI install layer: only package manifests (bin/prune.sh → ./out)
# -----------------------------------------------------------------------------
FROM toolchain AS installer

WORKDIR /app
COPY --chown=app:app ./out /app
COPY --chown=app:app ./.yarn /app/.yarn
COPY --chown=app:app ./.yarnrc.yml /app/.yarnrc.yml
RUN --mount=type=cache,target=/usr/local/share/.cache/yarn \
	yarn install --immutable --inline-builds

# -----------------------------------------------------------------------------
# CI build
# -----------------------------------------------------------------------------
FROM toolchain AS builder

ARG TURBO_TEAM
ARG TURBO_TOKEN
ARG TURBO_API
ARG TURBO_CACHE=local:rw,remote:rw

WORKDIR /app
COPY --chown=app:app . /app
COPY --from=installer --chown=app:app /app /app

ENV TURBO_TEAM=$TURBO_TEAM
ENV TURBO_API=$TURBO_API
ENV TURBO_CACHE=$TURBO_CACHE

RUN echo "# Build time .env config!" >> /app/.env && \
	echo "COOKIE_SECRET=undefined" >> /app/.env && \
	echo "DATABASE_URL=undefined" >> /app/.env && \
	echo "REDIS_URL=undefined" >> /app/.env && \
	echo "FILE_FIELD_ADAPTER=local" >> /app/.env && \
	echo "NEXT_TELEMETRY_DISABLED=1" >> /app/.env && \
	echo "NODE_ENV=production" >> /app/.env

RUN chmod +x ./bin/run_condo_domain_tests.sh

RUN --mount=type=secret,id=TURBO_TOKEN,required=false \
	--mount=type=cache,target=/usr/local/share/.cache/yarn \
	--mount=type=cache,target=/app/.turbo \
	set -ex \
	&& set +x \
	&& if [ -f /run/secrets/TURBO_TOKEN ]; then export TURBO_TOKEN="$(cat /run/secrets/TURBO_TOKEN)"; \
	elif [ -n "${TURBO_TOKEN}" ]; then export TURBO_TOKEN="${TURBO_TOKEN}"; fi \
	&& set -x \
	&& yarn build \
	&& rm -rf /app/out \
	&& rm -rf /app/.env \
	&& rm -rf /app/.config /app/.cache /app/.docker \
	&& find /app -type d -path '*/.next/cache' -prune -exec rm -rf {} + \
	&& find /app -type d -name '.turbo' ! -path '/app/.turbo' -prune -exec rm -rf {} + \
	&& find /app -type f \( -name '*.tsbuildinfo' -o -name '.eslintcache' \) -delete \
	&& ls -lah /app/

FROM runtime-base AS runtime
USER app:app
WORKDIR /app
COPY --from=builder --chown=app:app /app /app
