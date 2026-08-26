import { DataSource } from 'typeorm';

import { runMigrations } from '../../../shared/database/migrator';

import { maintenanceDatabaseUrl, testDatabaseUrl } from './database';

// Runs once before any spec: drops and recreates the dedicated test database,
// then migrates it with the same runner `make migrate` uses. One code path, so
// the suite can never pass against a schema development would not produce.
export default async function globalSetup(): Promise<void> {
  const database = new URL(testDatabaseUrl()).pathname.replace(/^\//, '');

  const maintenance = new DataSource({
    type: 'postgres',
    url: maintenanceDatabaseUrl(),
    synchronize: false,
    logging: false,
  });

  await maintenance.initialize();
  try {
    await maintenance.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await maintenance.query(`CREATE DATABASE "${database}"`);
  } finally {
    await maintenance.destroy();
  }

  const target = new DataSource({
    type: 'postgres',
    url: testDatabaseUrl(),
    synchronize: false,
    logging: false,
  });

  await target.initialize();
  try {
    await runMigrations(target);
  } finally {
    await target.destroy();
  }
}
