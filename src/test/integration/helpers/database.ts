import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { config as loadDotenv } from 'dotenv';
import { DataSource, QueryRunner } from 'typeorm';

// Relative on purpose: Jest's `globalSetup` runs outside `moduleNameMapper`,
// so the `@/` alias is not resolvable from this module.
import { ENV_FILES } from '../../../shared/config/env.loader';

/**
 * Integration tests run against a real PostgreSQL instance (see docker-compose.yml),
 * but never against the development database: the URL below points at a dedicated
 * `<database>_test` database that global-setup.ts creates and migrates once per run.
 */

const PROJECT_ROOT = join(__dirname, '..', '..', '..', '..');
const MIGRATIONS_DIR = join(PROJECT_ROOT, 'migrations');

const DEFAULT_URL = 'postgresql://supercool:changeme@localhost:5432/ledger';

// Same precedence the application uses, so the suite talks to the same server
// the developer's `.env` points at. Loaded here because this module is the one
// thing both the Jest global setup and every worker process import.
for (const path of ENV_FILES) {
  loadDotenv({ path, override: false, quiet: true });
}

/** Every table the ledger owns, ordered so a truncate reads top-down. */
export const LEDGER_TABLES = [
  'outbox_events',
  'idempotency_records',
  'postings',
  'fx_quotes',
  'journal_entries',
  'account_balances',
  'accounts',
] as const;

export function testDatabaseUrl(): string {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;

  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_URL);
  const database = url.pathname.replace(/^\//, '') || 'ledger';
  url.pathname = `/${database}_test`;
  return url.toString();
}

/** Same server, but the maintenance database — used to CREATE DATABASE. */
export function maintenanceDatabaseUrl(): string {
  const url = new URL(testDatabaseUrl());
  url.pathname = '/postgres';
  return url.toString();
}

/**
 * Every migration, concatenated in filename order — the same order a deployment
 * applies them in. Read from disk rather than listed here so a new migration is
 * picked up by the suite without a second place to remember to update.
 */
export function schemaSql(): string {
  return readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.sql'))
    .sort()
    .map((file) => readFileSync(join(MIGRATIONS_DIR, file), 'utf8'))
    .join('\n');
}

export interface TestDataSourceOptions {
  /** Pool ceiling. A value of 1 makes connection leaks observable. */
  maxConnections?: number;
}

export async function createTestDataSource(
  options: TestDataSourceOptions = {},
): Promise<DataSource> {
  const dataSource = new DataSource({
    type: 'postgres',
    url: testDatabaseUrl(),
    synchronize: false,
    logging: false,
    extra: {
      max: options.maxConnections ?? 5,
      // Fail fast instead of hanging forever when the pool is exhausted.
      connectionTimeoutMillis: 5_000,
    },
  });

  await dataSource.initialize();
  return dataSource;
}

/**
 * TRUNCATE bypasses the row-level append-only triggers (they only fire on
 * UPDATE/DELETE), which is what makes per-test isolation possible at all.
 */
export async function truncateAll(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    `TRUNCATE TABLE ${LEDGER_TABLES.join(', ')} RESTART IDENTITY CASCADE`,
  );
}

export async function countRows(
  dataSource: DataSource,
  table: string,
): Promise<number> {
  const rows: { count: string }[] = await dataSource.query(
    `SELECT count(*)::text AS count FROM ${table}`,
  );
  return Number(rows[0].count);
}

/**
 * Raw transactional access, for the cases the repositories deliberately do not
 * expose (UPDATE/DELETE guards) or do not own (the idempotency store, which is
 * constructed from a QueryRunner rather than from the LedgerContext).
 */
export async function inTransaction<T>(
  dataSource: DataSource,
  work: (runner: QueryRunner) => Promise<T>,
): Promise<T> {
  const runner: QueryRunner = dataSource.createQueryRunner();
  await runner.connect();
  await runner.startTransaction();

  try {
    const result = await work(runner);
    await runner.commitTransaction();
    return result;
  } catch (error) {
    await runner.rollbackTransaction();
    throw error;
  } finally {
    await runner.release();
  }
}
