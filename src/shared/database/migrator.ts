import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { DataSource } from 'typeorm';

const MIGRATIONS_DIR = join(process.cwd(), 'migrations');

export interface MigrationOutcome {
  applied: string[];
  skipped: string[];
}

// A file that changed after being applied is a bug, not something to reapply:
// the schema and the file have diverged and nobody would ever find out.
export class MigrationChangedError extends Error {
  constructor(
    readonly version: string,
    readonly appliedChecksum: string,
    readonly currentChecksum: string,
  ) {
    super(
      `Migration ${version} was already applied but its contents changed.\n` +
        `  applied: ${appliedChecksum}\n  current: ${currentChecksum}\n` +
        `Write a new migration instead of editing one that has run.`,
    );
    this.name = 'MigrationChangedError';
  }
}

interface AppliedRow {
  version: string;
  checksum: string;
}

const checksumOf = (contents: string): string =>
  createHash('sha256').update(contents).digest('hex');

export function migrationFiles(dir = MIGRATIONS_DIR): string[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.sql'))
    .sort();
}

export async function runMigrations(
  dataSource: DataSource,
  dir = MIGRATIONS_DIR,
): Promise<MigrationOutcome> {
  await dataSource.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       version    TEXT        PRIMARY KEY,
       checksum   TEXT        NOT NULL,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
  );

  const rows: AppliedRow[] = await dataSource.query(
    `SELECT version, checksum FROM schema_migrations`,
  );
  const applied = new Map(rows.map((row) => [row.version, row.checksum]));

  const outcome: MigrationOutcome = { applied: [], skipped: [] };

  for (const version of migrationFiles(dir)) {
    const contents = readFileSync(join(dir, version), 'utf8');
    const checksum = checksumOf(contents);
    const previous = applied.get(version);

    if (previous === checksum) {
      outcome.skipped.push(version);
      continue;
    }

    if (previous !== undefined) {
      throw new MigrationChangedError(version, previous, checksum);
    }

    // Postgres has transactional DDL, so a migration that fails halfway is
    // never recorded as done.
    const runner = dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();

    try {
      await runner.query(contents);
      await runner.query(
        `INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)`,
        [version, checksum],
      );
      await runner.commitTransaction();
    } catch (error) {
      await runner.rollbackTransaction();
      throw error;
    } finally {
      await runner.release();
    }

    outcome.applied.push(version);
  }

  return outcome;
}
