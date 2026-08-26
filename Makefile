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

# Derived from the POSTGRES_* values above so a password lives in one place.
# Set DATABASE_URL in .env only to point at a database compose does not run.
DATABASE_URL ?= postgresql://$(POSTGRES_USER):$(POSTGRES_PASSWORD)@$(POSTGRES_HOST):$(POSTGRES_PORT)/$(POSTGRES_DB)
export DATABASE_URL

.PHONY: up down logs psql reset test keys serve migrate seed

## Start the database in the background and wait until it is healthy.
up:
	$(COMPOSE) up -d --wait $(DB_SERVICE)

## Stop and remove the containers (data volume is kept).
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

## Run the test suite.
test:
	yarn test

## Generate the RSA keypair the API signs and verifies tokens with.
keys:
	node scripts/generate-keys.js

## Run the API against the local database.
serve:
	yarn start:dev

## Populate the development database with a demo ledger (run `up` and `migrate` first).
seed:
	yarn seed

## Apply pending migrations, recording each one in schema_migrations.
migrate:
	yarn migrate
