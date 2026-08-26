import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  Inject,
  Logger,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { DataSource } from 'typeorm';

import { CurrentUser } from '@/modules/iam/current-user.decorator';
import { RequiredScopes, ScopesGuard } from '@/modules/iam/scopes.guard';
import type { AccessTokenClaims } from '@/modules/iam/token.service';
import {
  AUTHENTICATED_PROBLEMS,
  ApiProblemResponses,
  INTERNAL_PROBLEM,
} from '@/shared/http/api-problem.decorator';
import { Currency } from '@/shared/kernel/currency';
import { Money } from '@/shared/kernel/money';

import { DATA_SOURCE } from '../../ledger.tokens';
import { TamperDto, TamperResponse } from './dto/demo-tamper.dto';

/** How much every attack moves, so a report is read against a known number. */
const DAMAGE = '50.00';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Breaks the ledger on purpose, so that `GET /v1/reconciliation` can be shown
 * catching it rather than merely asserted to.
 *
 * This controller is **not registered at all** unless `DEMO_MODE` is on — see
 * `LedgerModule.register()`. A route that exists and refuses is still a route:
 * it appears in the OpenAPI document, it is reachable, and it is one
 * misconfigured guard away from working. Off means absent, so a production
 * deployment answers 404 because there is nothing there.
 *
 * It reaches the database through `DataSource` directly rather than through the
 * unit of work, which is the honest shape: there is no use case for corrupting
 * a ledger, and every write path the application owns refuses to do it.
 */
@ApiTags('Demo')
@ApiBearerAuth('access-token')
@Controller({ path: 'demo', version: '1' })
@UseGuards(ScopesGuard)
@RequiredScopes('ledger:audit')
export class DemoTamperController {
  private readonly logger = new Logger(DemoTamperController.name);

  constructor(@Inject(DATA_SOURCE) private readonly dataSource: DataSource) {}

  @Post('tamper')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Corrupt the ledger on purpose (demo mode only)',
    description:
      'Exists to prove the reconciliation report works. It writes damage no ' +
      'application code path can write, then `GET /v1/reconciliation` is ' +
      'expected to report `BREAKS_FOUND`.\n\n' +
      'Three gates, not one: the route is only registered when `DEMO_MODE` ' +
      'is on (otherwise it is absent and answers 404), it requires the ' +
      '`ledger:audit` scope, and every call is logged at warn level with the ' +
      'calling subject, the kind and the target.\n\n' +
      'The kinds do not cost the same. `EDIT_BALANCE` is a plain `UPDATE` — ' +
      '`account_balances` is a derived cache with no append-only trigger, so ' +
      'anyone who can write to the database can do it. `EDIT_POSTING` and ' +
      '`DELETE_ENTRY` first have to `ALTER TABLE ... DISABLE TRIGGER`, which ' +
      'is table-owner privilege. That asymmetry is the point: the journal is ' +
      'defended, the cache derived from it is not, and reconciliation is what ' +
      'notices when the two stop agreeing.',
  })
  @ApiOkResponse({
    description: 'What was broken, so the report can be read against it.',
    type: TamperResponse,
  })
  @ApiProblemResponses(
    ...AUTHENTICATED_PROBLEMS,
    { status: 400, description: '`kind` is unknown, or `target` is missing.' },
    {
      status: 403,
      description:
        'The token is missing the `ledger:audit` scope. A customer token gets ' +
        'this.',
    },
    {
      status: 404,
      description:
        'No such account or journal entry. Also what the whole route answers ' +
        'when demo mode is off.',
    },
    INTERNAL_PROBLEM,
  )
  async tamper(
    @Body() body: TamperDto,
    @CurrentUser() user: AccessTokenClaims,
  ): Promise<TamperResponse> {
    // Logged before the work, not after, so an attempt that fails validation
    // or hits an unknown target is on the record too.
    this.logger.warn(
      `Ledger tampering requested: kind=${body.kind} ` +
        `target=${body.target ?? '(none)'} subject=${user.sub}`,
    );

    const target = body.target;
    if (!target) {
      throw new BadRequestException(
        `target is required for ${body.kind}: ` +
          (body.kind === 'EDIT_BALANCE'
            ? 'an account id'
            : 'a journal entry id'),
      );
    }

    const note = await this.apply(body.kind, target);

    return { kind: body.kind, target, note };
  }

  private apply(kind: TamperDto['kind'], target: string): Promise<string> {
    switch (kind) {
      case 'EDIT_BALANCE':
        return this.editBalance(target);
      case 'EDIT_POSTING':
        return this.editPosting(target);
      case 'DELETE_ENTRY':
        return this.deleteEntry(target);
    }
  }

  /**
   * The cheap attack. `account_balances` is a materialised cache with no
   * append-only trigger, so this is one `UPDATE` and no privileges beyond
   * write access. Nothing in the journal changes, so the hash chain still
   * verifies — only the recomputed-versus-stored check catches it.
   */
  private async editBalance(accountId: string): Promise<string> {
    const rows: { currency: string }[] = await this.dataSource.query(
      `SELECT currency FROM account_balances WHERE account_id = $1`,
      [accountId],
    );

    if (rows.length === 0) {
      throw new NotFoundException(`No account balance for ${accountId}`);
    }

    const currency = Currency.fromCode(rows[0].currency);
    const damage = Money.fromDecimalString(DAMAGE, currency).minorUnits;

    await this.dataSource.query(
      `UPDATE account_balances
          SET balance_minor = balance_minor + $2::bigint,
              updated_at = now()
        WHERE account_id = $1`,
      [accountId, damage.toString()],
    );

    return (
      `Added ${DAMAGE} ${currency.code} to the stored balance of ${accountId} ` +
      `without a posting to justify it. The journal is untouched, so the hash ` +
      `chain still verifies — the recomputed-versus-stored check is what sees this.`
    );
  }

  /**
   * The expensive attack. `postings` is append-only at the database level, so
   * this needs the trigger disabled first. It trips three checks at once: the
   * entry no longer balances, the entry no longer hashes to what is stored,
   * and the account's postings no longer sum to its stored balance.
   */
  private async editPosting(entryId: string): Promise<string> {
    this.assertLooksLikeEntryId(entryId);

    const postings: {
      id: string;
      currency: string;
      direction: string;
      account_id: string;
    }[] = await this.dataSource.query(
      `SELECT id::text AS id, currency, direction, account_id
         FROM postings
        WHERE entry_id = $1
        ORDER BY position, id
        LIMIT 1`,
      [entryId],
    );

    if (postings.length === 0) {
      throw new NotFoundException(`No journal entry ${entryId}`);
    }

    const leg = postings[0];
    const currency = Currency.fromCode(leg.currency);
    const damage = Money.fromDecimalString(DAMAGE, currency).minorUnits;

    await this.withTriggersDisabled(() =>
      this.dataSource.query(
        `UPDATE postings SET amount_minor = amount_minor + $2::bigint WHERE id = $1`,
        [leg.id, damage.toString()],
      ),
    );

    return (
      `Raised the ${leg.direction} leg on ${leg.account_id} of entry ${entryId} ` +
      `by ${DAMAGE} ${currency.code}. The entry no longer balances, no longer ` +
      `hashes to its stored hash, and no longer agrees with the account balance.`
    );
  }

  /**
   * Removing a row from a ledger is never a single delete: the postings, the
   * outbox event and the idempotency record all point at the entry, and a
   * later reversal may too. The chain still notices — the entry after the hole
   * points at a predecessor that is no longer there.
   */
  private async deleteEntry(entryId: string): Promise<string> {
    this.assertLooksLikeEntryId(entryId);

    const entries: { sequence: string }[] = await this.dataSource.query(
      `SELECT sequence::text AS sequence FROM journal_entries WHERE id = $1`,
      [entryId],
    );

    if (entries.length === 0) {
      throw new NotFoundException(`No journal entry ${entryId}`);
    }

    await this.withTriggersDisabled(async () => {
      // A reversal pointing at this entry would have its foreign key rejected,
      // so the link is cut rather than the reversal deleted with it.
      await this.dataSource.query(
        `UPDATE journal_entries SET reversal_of = NULL WHERE reversal_of = $1`,
        [entryId],
      );
      await this.dataSource.query(
        `DELETE FROM outbox_events WHERE entry_id = $1`,
        [entryId],
      );
      await this.dataSource.query(
        `DELETE FROM idempotency_records WHERE entry_id = $1`,
        [entryId],
      );
      await this.dataSource.query(`DELETE FROM postings WHERE entry_id = $1`, [
        entryId,
      ]);
      await this.dataSource.query(`DELETE FROM journal_entries WHERE id = $1`, [
        entryId,
      ]);
    });

    return (
      `Removed entry ${entryId} at sequence ${entries[0].sequence}, along with ` +
      `its postings, outbox events and idempotency records. The entry after it ` +
      `still points at a predecessor that is gone.`
    );
  }

  /**
   * Postgres rejects a non-UUID as a 22P02, which would surface as a 500. An
   * id that cannot exist is a 404 like any other id that does not.
   */
  private assertLooksLikeEntryId(entryId: string): void {
    if (!UUID.test(entryId)) {
      throw new NotFoundException(`No journal entry ${entryId}`);
    }
  }

  /**
   * `journal_entries` and `postings` reject UPDATE and DELETE outright, so an
   * attacker with table-owner rights turns the triggers off first. The finally
   * block puts them back even when the mutation throws — leaving the journal
   * unprotected because a demo request failed would be a worse bug than the
   * one this endpoint exists to demonstrate.
   */
  private async withTriggersDisabled<T>(work: () => Promise<T>): Promise<T> {
    await this.dataSource.query(
      `ALTER TABLE journal_entries DISABLE TRIGGER journal_entries_append_only`,
    );
    await this.dataSource.query(
      `ALTER TABLE postings DISABLE TRIGGER postings_append_only`,
    );

    try {
      return await work();
    } finally {
      await this.dataSource.query(
        `ALTER TABLE postings ENABLE TRIGGER postings_append_only`,
      );
      await this.dataSource.query(
        `ALTER TABLE journal_entries ENABLE TRIGGER journal_entries_append_only`,
      );
    }
  }
}
