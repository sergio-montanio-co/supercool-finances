import { config as loadDotenv } from 'dotenv';

import type { AppConfig } from './app-config.interface';
import { validateEnv } from './env.validation';

/**
 * `.env` files, highest precedence first — matching `envFilePath` in
 * `AppConfigModule`. Real environment variables always win over both.
 */
export const ENV_FILES = ['.env.local', '.env'] as const;

/** Populates `process.env` from the `.env` files, without overriding what is already set. */
export function loadEnvFiles(): void {
  for (const path of ENV_FILES) {
    loadDotenv({ path, override: false, quiet: true });
  }
}

/**
 * Loads and validates the environment ahead of Nest's DI container.
 *
 * `AppConfigModule` validates too, so config is enforced no matter which
 * entrypoint boots the app. Doing it here as well simply means a bad `.env`
 * produces one readable listing instead of a listing wrapped in a Nest
 * initialization stack trace.
 */
export function loadAppConfig(): AppConfig {
  loadEnvFiles();
  return validateEnv(process.env);
}
