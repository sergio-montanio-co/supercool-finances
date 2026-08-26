import { config as loadDotenv } from 'dotenv';

import type { AppConfig } from './app-config.interface';
import { validateEnv } from './env.validation';

// Highest precedence first, matching envFilePath in AppConfigModule. Real
// environment variables win over both.
export const ENV_FILES = ['.env.local', '.env'] as const;

function loadEnvFiles(): void {
  for (const path of ENV_FILES) {
    loadDotenv({ path, override: false, quiet: true });
  }
}

// Validates ahead of Nest's container. AppConfigModule validates too, so config
// is enforced whichever entrypoint boots; doing it here as well just means a bad
// .env prints a readable listing instead of one buried in a Nest stack trace.
export function loadAppConfig(): AppConfig {
  loadEnvFiles();
  return validateEnv(process.env);
}
