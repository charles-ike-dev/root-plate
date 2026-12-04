import { loadEnvConfig } from "@next/env";

/**
 * For the database scripts (drizzle-kit, the seed), which Next doesn't start: reads the
 * env files exactly as `next dev` does (Next's own loader, same files, same order), so
 * they reach the same database as the app. A variable already set (the shell, CI) wins.
 * Relative imports only (drizzle-kit loads this).
 */
export function loadEnvFiles() {
  const quiet = { info: () => {}, error: console.error };
  loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production", quiet);
}
