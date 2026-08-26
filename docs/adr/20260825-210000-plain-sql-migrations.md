# ADR-003: Plain SQL migrations with a small runner

## Status
Accepted — 25 Aug 2026

## Context
The schema is not incidental to this project: append-only triggers, a deferred
per-currency balance constraint, and CHECK constraints that mirror domain rules
are a large part of what makes the ledger trustworthy. Reviewers are expected to
read it.

TypeORM is already a dependency and ships a migration CLI with a `migrations`
tracking table. The project deliberately uses no TypeORM entities.

Applying the `.sql` files with `psql` and relying on `IF NOT EXISTS` was the
first approach. It survives being re-run, but records nothing: editing a file
that has already been applied does nothing on the next run while the schema and
the file silently diverge.

## Decision
Keep migrations as plain `.sql` files. Apply them with a ~90 line runner that
records each one in `schema_migrations` with a checksum, and **aborts if an
applied file has changed**.

## Reasoning
Adopting TypeORM's migration CLI would reintroduce the ORM's opinions into the
one place the project most wants readable SQL, and require migrations to be
TypeScript classes or thin wrappers that read the SQL anyway.

The checksum guard is stricter than what either TypeORM or Sequelize provide by
default: those record that a version ran, not what ran. Turning a silent
divergence into a loud failure costs ten lines.

Development and the test suite share the runner, so a suite can never pass
against a schema development would not produce.

## Consequences
- A migration that has run is immutable. Corrections need a new file, which is
  the same discipline the ledger itself imposes on entries.
- No `migration:revert`. Rolling back means writing a migration that undoes the
  previous one — acceptable here, and arguably safer for a schema carrying
  invariants.
- The runner is ours to maintain. It is small enough to read in one sitting and
  covered by `src/test/integration/migrator.integration.spec.ts`.
