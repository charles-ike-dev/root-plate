import { defineConfig } from "drizzle-kit";
import { migrationUrl, withTls } from "./src/db/url";

// drizzle-kit doesn't read Next's env files: take the settings from .env.local if it's there.
try {
  process.loadEnvFile(".env.local");
} catch {
  // No .env.local: the variables come from the environment (CI, the host).
}

/**
 * Migrations (`npm run db:generate` writes them to drizzle/, `npm run db:migrate` applies
 * them). They run over DIRECT_URL when set: Supabase's direct or Session-mode connection,
 * as the Transaction-mode pooler in DATABASE_URL can't run them.
 */
const url = withTls(migrationUrl());
// Only `generate` works without a database; say what's missing rather than fail vaguely.
if (!url && !process.argv.includes("generate")) {
  console.error("DATABASE_URL is not set: see .env.example and the README (Database).");
  process.exit(1);
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
