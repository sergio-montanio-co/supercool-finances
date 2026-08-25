export interface OutboxEvent {
  id: string;
  entryId: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface OutboxRepository {
  enqueue(event: OutboxEvent): Promise<void>;
}
