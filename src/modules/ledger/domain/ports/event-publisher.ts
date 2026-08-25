import type { OutboxEvent } from './outbox.repository';

// Whatever carries events out of the service: a broker, a webhook, a log.
// Delivery is at-least-once, so a consumer on the other side must be
// idempotent — the same event can arrive twice after a retry.
export interface EventPublisher {
  publish(event: OutboxEvent): Promise<void>;
}
