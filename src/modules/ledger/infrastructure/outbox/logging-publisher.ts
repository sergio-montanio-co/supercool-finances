import { Injectable, Logger } from '@nestjs/common';

import type { EventPublisher } from '@/modules/ledger/domain/ports/event-publisher';
import type { OutboxEvent } from '@/modules/ledger/domain/ports/outbox.repository';

// Stands in for the broker this service would publish to. Swapping it for SNS
// or Kafka is a one-line provider change, which is the point of the port.
@Injectable()
export class LoggingEventPublisher implements EventPublisher {
  private readonly logger = new Logger(LoggingEventPublisher.name);

  publish(event: OutboxEvent): Promise<void> {
    this.logger.log(`${event.type} ${event.id} for entry ${event.entryId}`);
    return Promise.resolve();
  }
}
