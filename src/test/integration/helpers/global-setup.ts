import { DataSource } from 'typeorm';

import { maintenanceDatabaseUrl, schemaSql, testDatabaseUrl } from './database';

/**
 * Runs once, before any integration spec: drops and recreates the dedicated test
 * database from migrations/001_initial_schema.sql so every run starts from a schema
 * that is byte-for-byte the one the application ships.
 */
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
    await maintenance.query(
      `DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`,
    );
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
    await target.query(schemaSql());
  } finally {
    await target.destroy();
  }
}
