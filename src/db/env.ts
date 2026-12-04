/**
 * For the database scripts (drizzle-kit, the seed), which Next doesn't start: reads the
 * env files Next would, .env.local first. A variable already set (in the shell, CI, or an
 * earlier file) is never replaced. Relative imports only (drizzle-kit loads this).
 */
export function loadEnvFiles() {
  for (const file of [".env.local", ".env.development.local", ".env.development", ".env"]) {
    try {
      process.loadEnvFile(file);
    } catch {
      // No such file.
    }
  }
}
