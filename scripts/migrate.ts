import { DataSource } from 'typeorm';

import { ENV_FILES } from '../src/shared/config/env.loader';
import {
  MigrationChangedError,
  runMigrations,
} from '../src/shared/database/migrator';

async function main(): Promise<void> {
  const { config: loadDotenv } = await import('dotenv');
  for (const path of ENV_FILES) loadDotenv({ path, override: false, quiet: true });

  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (see .env.example)');

  const dataSource = new DataSource({ type: 'postgres', url, logging: false });
  await dataSource.initialize();

  try {
    const { applied, skipped } = await runMigrations(dataSource);

    for (const version of skipped) console.log(`  skipped  ${version}`);
    for (const version of applied) console.log(`  applied  ${version}`);
    console.log(
      `\n${applied.length} applied, ${skipped.length} already up to date.`,
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((error: unknown) => {
  // A changed migration gets the readable message; anything else gets a stack.
  if (error instanceof MigrationChangedError) console.error(`\n${error.message}\n`);
  else console.error(error);
  process.exit(1);
});
