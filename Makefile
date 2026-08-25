# Local dev helpers. Variables come from .env (see .env.example).
-include .env
export

COMPOSE ?= $(shell docker compose version >/dev/null 2>&1 && echo "docker compose" || echo "docker-compose")
DB_SERVICE ?= db
POSTGRES_USER ?= supercool
POSTGRES_DB ?= ledger

.PHONY: up down logs psql reset test keys serve migrate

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

## Apply every migration, in order, to the development database.
migrate:
	@for file in migrations/*.sql; do \
		echo "applying $$file"; \
		$(COMPOSE) exec -T $(DB_SERVICE) psql -v ON_ERROR_STOP=1 -U $(POSTGRES_USER) -d $(POSTGRES_DB) < $$file || exit 1; \
	done
