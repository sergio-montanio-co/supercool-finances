import { DataSource } from 'typeorm';

import {
  MigrationChangedError,
  migrationFiles,
  runMigrations,
} from '@/shared/database/migrator';

import { createTestDataSource } from './helpers/database';

// global-setup already migrated this database, so these specs observe a
// migrator that has done its job rather than setting one up.
describe('Migration runner', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createTestDataSource({ maxConnections: 2 });
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  it('records every migration it applied', async () => {
    const rows: { version: string }[] = await dataSource.query(
      `SELECT version FROM schema_migrations ORDER BY version`,
    );

    expect(rows.map((row) => row.version)).toEqual(migrationFiles());
  });

  it('applies nothing on a second run', async () => {
    const outcome = await runMigrations(dataSource);

    expect(outcome.applied).toHaveLength(0);
    expect(outcome.skipped).toEqual(migrationFiles());
  });

  it('refuses to run when an applied migration has changed', async () => {
    const [version] = migrationFiles();
    const [{ checksum }]: { checksum: string }[] = await dataSource.query(
      `SELECT checksum FROM schema_migrations WHERE version = $1`,
      [version],
    );

    // Standing in for someone editing a file that already ran: same effect,
    // the recorded checksum no longer matches the file on disk.
    await dataSource.query(
      `UPDATE schema_migrations SET checksum = 'tampered' WHERE version = $1`,
      [version],
    );

    try {
      await expect(runMigrations(dataSource)).rejects.toThrow(
        MigrationChangedError,
      );
      // Silently reapplying would leave the schema and the file diverged with
      // nothing to notice it.
      await expect(runMigrations(dataSource)).rejects.toThrow(version);
    } finally {
      await dataSource.query(
        `UPDATE schema_migrations SET checksum = $2 WHERE version = $1`,
        [version, checksum],
      );
    }
  });
});
