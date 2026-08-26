# Local dev helpers. Variables come from .env (see .env.example).
-include .env
export

COMPOSE ?= $(shell docker compose version >/dev/null 2>&1 && echo "docker compose" || echo "docker-compose")
DB_SERVICE ?= db
POSTGRES_USER ?= supercool
POSTGRES_DB ?= ledger
POSTGRES_PASSWORD ?= changeme
POSTGRES_HOST ?= localhost
POSTGRES_PORT ?= 5432

API_PORT ?= 3000
WEB_PORT ?= 5173

# Derived from the POSTGRES_* values above so a password lives in one place.
# Set DATABASE_URL in .env only to point at a database compose does not run.
DATABASE_URL ?= postgresql://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@$(POSTGRES_HOST):$(POSTGRES_PORT)/$(POSTGRES_DB)
export DATABASE_URL

.DEFAULT_GOAL := help

.PHONY: help env node install keys up down logs psql reset migrate seed serve \
        web demo test typecheck test-unit test-integration test-concurrency \
        test-e2e test-arch test-dead-code test-web

## Every target, with what it does.
help:
	@awk 'BEGIN { FS = ":" } \
	     /^## / { doc = substr($$0, 4); next } \
	     /^[a-z][a-z0-9-]*:/ { if (doc != "") printf "  \033[1m%-18s\033[0m %s\n", $$1, doc; doc = "" }' \
	     $(MAKEFILE_LIST)

# --- toolchain ---------------------------------------------------------------

# CI and the Dockerfile both run Node 22, and .nvmrc pins the exact version so
# nvm and this Makefile agree on one number. The frontend suite is the part
# that actually breaks elsewhere: from Node 25 on, fetch() brand-checks its
# `signal` instead of duck-typing it, and the AbortSignal jsdom installs in the
# test global is not the one Node's fetch accepts. Every read React Query
# cancels through a signal then fails before it is sent, and fifteen web tests
# hang on data that never arrives.
#
# Rather than ask for `nvm use` — nvm is a shell function, so a recipe cannot
# call it, and it may not be installed at all — an unsupported local Node is
# answered by fetching the pinned one into .toolchain/ and putting it first on
# PATH for every recipe. yarn and npx are resolved through `env node`, so they
# come along. Nothing outside this directory is touched.
NODE_VERSION := $(shell cat .nvmrc)
NODE_MAJOR_MIN := 22
NODE_MAJOR_MAX := 24

LOCAL_NODE_MAJOR := $(shell node -p 'process.versions.node.split(".")[0]' 2>/dev/null)
LOCAL_NODE_OK := $(shell [ -n "$(LOCAL_NODE_MAJOR)" ] \
                     && [ "$(LOCAL_NODE_MAJOR)" -ge $(NODE_MAJOR_MIN) ] \
                     && [ "$(LOCAL_NODE_MAJOR)" -le $(NODE_MAJOR_MAX) ] && echo yes)

TOOLCHAIN := $(CURDIR)/.toolchain
NODE_OS := $(shell uname -s | tr '[:upper:]' '[:lower:]')
NODE_ARCH := $(shell uname -m | sed -e 's/^x86_64$$/x64/' -e 's/^aarch64$$/arm64/')
NODE_DIST := node-v$(NODE_VERSION)-$(NODE_OS)-$(NODE_ARCH)
NODE_HOME := $(TOOLCHAIN)/$(NODE_DIST)
NODE_BASE_URL := https://nodejs.org/dist/v$(NODE_VERSION)

# Empty when the local Node is already one the suites pass on, so the usual
# case adds nothing. A bin directory that does not exist yet is simply skipped
# by the shell, which keeps every target that does not need Node working.
ifneq ($(LOCAL_NODE_OK),yes)
export PATH := $(NODE_HOME)/bin:$(PATH)
endif

## Put a Node the suites pass on first on PATH, fetching it once if need be.
node:
ifeq ($(LOCAL_NODE_OK),yes)
	@:
else
	@if [ ! -x "$(NODE_HOME)/bin/node" ]; then \
	  case "$(NODE_OS)-$(NODE_ARCH)" in \
	    darwin-arm64|darwin-x64|linux-arm64|linux-x64) ;; \
	    *) echo "No prebuilt Node for $(NODE_OS)-$(NODE_ARCH). Install Node $(NODE_VERSION) and re-run."; exit 1 ;; \
	  esac; \
	  printf '\033[1;33m▸ Node %s cannot run the web suite. Fetching Node %s into .toolchain/ (once).\033[0m\n' \
	    "$$(node -v 2>/dev/null || echo 'not found')" "$(NODE_VERSION)"; \
	  mkdir -p "$(TOOLCHAIN)"; \
	  curl -fsSL -o "$(TOOLCHAIN)/$(NODE_DIST).tar.gz" "$(NODE_BASE_URL)/$(NODE_DIST).tar.gz" \
	    || { echo "Could not download $(NODE_BASE_URL)/$(NODE_DIST).tar.gz"; exit 1; }; \
	  curl -fsSL "$(NODE_BASE_URL)/SHASUMS256.txt" | grep " $(NODE_DIST).tar.gz$$" \
	    > "$(TOOLCHAIN)/$(NODE_DIST).sha256" \
	    || { echo "Could not read the published checksums"; exit 1; }; \
	  if command -v shasum >/dev/null 2>&1; then CHECK="shasum -a 256 -c"; else CHECK="sha256sum -c"; fi; \
	  ( cd "$(TOOLCHAIN)" && $$CHECK "$(NODE_DIST).sha256" >/dev/null ) \
	    || { echo "Checksum mismatch — refusing to unpack."; rm -f "$(TOOLCHAIN)/$(NODE_DIST).tar.gz"; exit 1; }; \
	  tar -xzf "$(TOOLCHAIN)/$(NODE_DIST).tar.gz" -C "$(TOOLCHAIN)"; \
	  rm -f "$(TOOLCHAIN)/$(NODE_DIST).tar.gz" "$(TOOLCHAIN)/$(NODE_DIST).sha256"; \
	fi
	@printf '\033[2m  Using Node %s from .toolchain/ — the local Node %s is outside %s-%s.\033[0m\n' \
	  "$(NODE_VERSION)" "$(LOCAL_NODE_MAJOR)" "$(NODE_MAJOR_MIN)" "$(NODE_MAJOR_MAX)"
endif

# --- environment -------------------------------------------------------------

## Create .env from the example. Never overwrites an existing one.
env:
	@if [ -f .env ]; then \
	  echo ".env already exists — left alone"; \
	else \
	  cp .env.example .env && echo "Wrote .env from .env.example"; \
	fi

# The service and the frontend have separate lockfiles — web/ is not a yarn
# workspace — so both need their own install.
## Install the dependencies of the service and of the frontend.
install: node
	@yarn install --frozen-lockfile
	@cd web && yarn install --frozen-lockfile

## Generate the RSA keypair the API signs and verifies tokens with.
keys: node
	@node scripts/generate-keys.js

# --- database ----------------------------------------------------------------

## Start the database in the background and wait until it is healthy.
up:
	$(COMPOSE) up -d --wait $(DB_SERVICE)

## Stop and remove the containers (the data volume is kept).
down:
	$(COMPOSE) down

## Follow the database logs.
logs:
	$(COMPOSE) logs -f $(DB_SERVICE)

## Open an interactive psql shell against the running database.
psql:
	$(COMPOSE) exec $(DB_SERVICE) psql -U $(POSTGRES_USER) -d $(POSTGRES_DB)

## Destroy the data volume and recreate a fresh database.
reset:
	$(COMPOSE) down -v
	$(COMPOSE) up -d --wait $(DB_SERVICE)

## Apply pending migrations, recording each one in schema_migrations.
migrate: node
	@yarn migrate

## Populate the development database with a demo ledger.
seed: node
	@yarn seed

# --- running -----------------------------------------------------------------

## Run the API against the local database. DEMO_MODE comes from .env.
serve: node
	yarn start:dev

## Run the demo frontend (the API must already be up).
web: node
	cd web && yarn dev

# Order matters: compose reads POSTGRES_* from .env, and the API reads the key
# pair at boot. DEMO_MODE is forced on here rather than read from .env, which
# defaults it off: without it POST /v1/auth/tokens answers 403 and the UI has
# no way to sign in. Both servers share this recipe's process group, so Ctrl-C
# reaches them; the trap covers being signalled another way.
## Everything from nothing: .env, keys, a fresh seeded database, API and UI.
demo: env install keys reset migrate seed
	@printf '\n\033[1;32m▸ API http://localhost:$(API_PORT)  ·  UI http://localhost:$(WEB_PORT)\033[0m\n'
	@echo "  Ctrl-C stops both."
	@echo ""
	@trap 'kill 0' INT TERM; \
	DEMO_MODE=true yarn start:dev & \
	for _ in $$(seq 1 60); do \
	  curl -s -o /dev/null "http://localhost:$(API_PORT)/v1/reconciliation" && break; \
	  sleep 1; \
	done; \
	(cd web && yarn dev --port $(WEB_PORT) --strictPort) & \
	wait

# --- verification ------------------------------------------------------------

## Everything: types, architecture, dead code, and every suite including the UI.
test: install up
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'Typecheck'
	@$(MAKE) --no-print-directory typecheck
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'Architecture: the domain may not import the framework'
	@$(MAKE) --no-print-directory test-arch
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'Dead code'
	@$(MAKE) --no-print-directory test-dead-code
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'Unit: the domain, no IO'
	@$(MAKE) --no-print-directory test-unit
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'Integration: real Postgres, concurrency suite included'
	@$(MAKE) --no-print-directory test-integration
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'End to end: the assembled app over HTTP'
	@$(MAKE) --no-print-directory test-e2e
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'Frontend: types, lint and suite'
	@$(MAKE) --no-print-directory test-web
	@printf '\n\033[1;32m▸ %s\033[0m\n' 'All green'

## Typecheck the service.
typecheck: node
	@npx tsc --noEmit -p tsconfig.json

## The domain in isolation, no database needed.
test-unit: node
	@yarn test:unit

## Real Postgres, real repositories. Includes the concurrency suite.
test-integration: node
	@yarn test:integration

## Only the racing subset of the integration suite, on its own.
test-concurrency: node
	@yarn test:concurrency

## The real HTTP surface over supertest.
test-e2e: node
	@yarn test:e2e

## Layering rules, via dependency-cruiser.
test-arch: node
	@yarn test:arch

## Unused files, exports and dependencies, via knip.
test-dead-code: node
	@yarn test:dead-code

## The frontend: types, lint and its own suite.
test-web: node
	@cd web && yarn typecheck && yarn lint && yarn test
