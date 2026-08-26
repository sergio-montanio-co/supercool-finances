import { apiFetch } from './client';
import type {
  AccessToken,
  Balance,
  CashMovementInput,
  CashMovementResult,
  FxTransferInput,
  FxTransferResult,
  Quote,
  QuoteInput,
  Reconciliation,
  ReversalInput,
  ReversalResult,
  StatementLine,
  StatementParams,
  TamperKind,
  TamperResult,
  TransferInput,
  TransferResult,
} from './types';

const encode = (accountId: string): string => encodeURIComponent(accountId);

export const api = {
  issueToken: (subject: string): Promise<AccessToken> =>
    apiFetch('/auth/tokens', {
      method: 'POST',
      body: { subject },
      anonymous: true,
    }),

  balance: (accountId: string, signal?: AbortSignal): Promise<Balance> =>
    apiFetch(`/accounts/${encode(accountId)}/balance`, { signal }),

  statement: (
    accountId: string,
    params: StatementParams = {},
    signal?: AbortSignal,
  ): Promise<StatementLine[]> =>
    apiFetch(`/accounts/${encode(accountId)}/statement`, {
      query: { limit: params.limit, before: params.before },
      signal,
    }),

  deposit: (
    accountId: string,
    body: CashMovementInput,
    idempotencyKey: string,
  ): Promise<CashMovementResult> =>
    apiFetch(`/accounts/${encode(accountId)}/deposits`, {
      method: 'POST',
      body,
      idempotencyKey,
    }),

  withdraw: (
    accountId: string,
    body: CashMovementInput,
    idempotencyKey: string,
  ): Promise<CashMovementResult> =>
    apiFetch(`/accounts/${encode(accountId)}/withdrawals`, {
      method: 'POST',
      body,
      idempotencyKey,
    }),

  transfer: (
    body: TransferInput,
    idempotencyKey: string,
  ): Promise<TransferResult> =>
    apiFetch('/transfers', { method: 'POST', body, idempotencyKey }),

  fxTransfer: (
    body: FxTransferInput,
    idempotencyKey: string,
  ): Promise<FxTransferResult> =>
    apiFetch('/transfers/fx', { method: 'POST', body, idempotencyKey }),

  reverse: (
    body: ReversalInput,
    idempotencyKey: string,
  ): Promise<ReversalResult> =>
    apiFetch('/transfers/reversals', { method: 'POST', body, idempotencyKey }),

  // No Idempotency-Key: quoting writes no entry, and a quote is single-use by
  // design — replaying one would be the opposite of what the route is for.
  quote: (body: QuoteInput): Promise<Quote> =>
    apiFetch('/quotes', { method: 'POST', body }),

  reconciliation: (signal?: AbortSignal): Promise<Reconciliation> =>
    apiFetch('/reconciliation', { signal }),

  tamper: (body: { kind: TamperKind; target: string }): Promise<TamperResult> =>
    apiFetch('/demo/tamper', { method: 'POST', body }),
};
