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

.PHONY: help env install keys up down logs psql reset migrate seed serve web demo \
        test typecheck test-unit test-integration test-concurrency test-e2e \
        test-arch test-dead-code test-web

## Every target, with what it does.
help:
	@awk 'BEGIN { FS = ":" } \
	     /^## / { doc = substr($$0, 4); next } \
	     /^[a-z][a-z0-9-]*:/ { if (doc != "") printf "  \033[1m%-18s\033[0m %s\n", $$1, doc; doc = "" }' \
	     $(MAKEFILE_LIST)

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
install:
	@yarn install --frozen-lockfile
	@cd web && yarn install --frozen-lockfile

## Generate the RSA keypair the API signs and verifies tokens with.
keys:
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
migrate:
	@yarn migrate

## Populate the development database with a demo ledger.
seed:
	@yarn seed

# --- running -----------------------------------------------------------------

## Run the API against the local database. DEMO_MODE comes from .env.
serve:
	yarn start:dev

## Run the demo frontend (the API must already be up).
web:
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
typecheck:
	@npx tsc --noEmit -p tsconfig.json

## The domain in isolation, no database needed.
test-unit:
	@yarn test:unit

## Real Postgres, real repositories. Includes the concurrency suite.
test-integration:
	@yarn test:integration

## Only the racing subset of the integration suite, on its own.
test-concurrency:
	@yarn test:concurrency

## The real HTTP surface over supertest.
test-e2e:
	@yarn test:e2e

## Layering rules, via dependency-cruiser.
test-arch:
	@yarn test:arch

## Unused files, exports and dependencies, via knip.
test-dead-code:
	@yarn test:dead-code

## The frontend: types, lint and its own suite.
test-web:
	@cd web && yarn typecheck && yarn lint && yarn test
