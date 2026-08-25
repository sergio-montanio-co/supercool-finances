# Pessimistic Locking and Transaction Isolation

## Status

Accepted — August 25, 2026

## Context

Multiple transactions may concurrently update the same customer balance. The system must prevent lost updates while allowing unrelated transactions to proceed concurrently.

## Decision

I will use pessimistic row-level locking with READ COMMITTED isolation.

I will not use optimistic locking with retries or SERIALIZABLE.

## Rationale

Pessimistic locking is appropriate because balance updates are a known contention point. A transaction locks the balance row before modifying it, causing conflicting transactions to wait instead of performing work that may later need to be retried.

I chose READ COMMITTED because explicit row-level locks provide the required coordination for conflicting balance updates without serializing unrelated transactions. SERIALIZABLE would add unnecessary contention and serialization failures for this use case.

## Consequences

### Positive

- Prevents lost updates on concurrent balance changes.
- Avoids application-level retry logic.
- Allows unrelated transactions to execute concurrently.

### Negative

- Concurrent transactions may block while waiting for locks.
- Lock ordering must be consistent to avoid deadlocks.
