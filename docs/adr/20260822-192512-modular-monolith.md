# Modular Monolith

## Status

Accepted — August 22, 2026

## Context

The assessment suggests a microservices architecture. The system manages customer balances and must guarantee the double-entry accounting invariant.

A ledger transaction may involve multiple postings that must be persisted atomically. Splitting the ledger across independently deployed services would turn a single business operation into a distributed transaction.

## Decision

I will implement the ledger as a single deployable modular monolith using Hexagonal Architecture (Ports and Adapters)

I will organize the application into well-defined modules, with domain logic isolated from frameworks, databases, and external integrations.

## Rationale

I consider the ledger itself to be the correct consistency boundary.

A single posting operation must guarantee that all its entries are committed atomically and that total debits equal total credits. A microservices approach would require distributed transactions or sagas to coordinate these changes.

Sagas provide eventual consistency and are useful for long-running distributed workflows, but I do not consider them appropriate for maintaining the fundamental invariants of a financial ledger.

Keeping the ledger within a single transactional boundary allows me to enforce these invariants using a local database transaction while still maintaining clear module boundaries internally.

I chose Hexagonal Architecture to keep the domain independent from NestJS, TypeORM, PostgreSQL, and external services, making the core accounting rules easier to test and evolve.

## Consequences

### Positive

- Strong transactional consistency for ledger operations.
- Double-entry invariants can be enforced atomically.
- Simpler deployment and operational model than microservices.
- Domain logic remains independent from infrastructure.
- Clear module boundaries allow future extraction if justified.

### Negative

- The application remains a single deployable unit.
- I need to maintain discipline around module and dependency boundaries.
- Some operations may eventually require scaling the entire application rather than an individual module.

### When to Revisit

I would revisit this decision if independent scaling, deployment, or operational requirements justify extracting a module into a separate service without compromising the ledger's consistency boundary.