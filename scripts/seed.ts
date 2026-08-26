import { NestFactory } from '@nestjs/core';

import { AppModule } from '@/app.module';
import { runSeed } from '@/modules/ledger/infrastructure/seed/seed';
import { loadAppConfig } from '@/shared/config/env.loader';
import { EnvValidationError } from '@/shared/config/env.validation';

type Summary = Awaited<ReturnType<typeof runSeed>>;

/**
 * Renders fixed-width columns. Amounts read as amounts only when their decimal
 * points line up, so the last column is right-aligned.
 */
function table(
  headers: string[],
  rows: string[][],
  alignRight: number[] = [],
): string {
  const widths = headers.map((header, column) =>
    Math.max(header.length, ...rows.map((row) => row[column].length)),
  );

  const line = (cells: string[]): string =>
    cells
      .map((cell, column) =>
        alignRight.includes(column)
          ? cell.padStart(widths[column])
          : cell.padEnd(widths[column]),
      )
      .join('  ')
      .trimEnd();

  return [
    `  ${line(headers)}`,
    `  ${line(widths.map((width) => '-'.repeat(width)))}`,
    ...rows.map((row) => `  ${line(row)}`),
  ].join('\n');
}

function print(summary: Summary): void {
  const created = summary.accounts.filter((account) => account.created).length;
  const posted = summary.entries.filter((entry) => !entry.replayed).length;

  console.log('\nAccounts');
  console.log(
    table(
      ['ACCOUNT', 'STATE'],
      summary.accounts.map((account) => [
        account.id,
        account.created ? 'created' : 'already present',
      ]),
    ),
  );

  console.log('\nHistory');
  console.log(
    table(
      ['KEY', 'MOVEMENT', 'RESULT'],
      summary.entries.map((entry) => [
        entry.key,
        entry.description,
        entry.replayed ? 'replayed' : 'posted',
      ]),
    ),
  );

  console.log('\nBalances');
  console.log(
    table(
      ['ACCOUNT', 'CURRENCY', 'BALANCE'],
      summary.balances.map((balance) => [
        balance.accountId,
        balance.currency,
        balance.balance,
      ]),
      [2],
    ),
  );

  const { status, breakCount, counts, chain } = summary.reconciliation;

  console.log(`\nReconciliation: ${status} (${breakCount} breaks)`);
  console.log(
    `  ${counts.entries} entries, ${counts.postings} postings, ` +
      `${counts.accounts} accounts; hash chain ` +
      `${chain.breaks.length === 0 ? 'intact' : 'BROKEN'} over ` +
      `${chain.entriesVerified} entries`,
  );

  console.log(
    `\nSeeded: ${created} of ${summary.accounts.length} accounts opened, ` +
      `${posted} of ${summary.entries.length} movements posted ` +
      `(the rest were already there).\n`,
  );
}

/**
 * Boots the application container — no HTTP server, no port — runs the seed
 * against whatever `DATABASE_URL` points at, prints what it did, and exits.
 */
async function main(): Promise<void> {
  loadAppConfig();

  const app = await NestFactory.createApplicationContext(AppModule, {
    abortOnError: false,
    // The outbox dispatcher and the DI container are chatty at boot; the seed's
    // own output is the point of running it.
    logger: ['warn', 'error'],
  });

  try {
    print(await runSeed(app));
  } finally {
    await app.close();
  }
}

main()
  // Explicit, so a connection the pool has not finished releasing cannot leave
  // the process hanging after the work is done.
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    if (error instanceof EnvValidationError) {
      console.error(`\n${error.message}\n`);
    } else {
      console.error(error);
    }
    process.exit(1);
  });
