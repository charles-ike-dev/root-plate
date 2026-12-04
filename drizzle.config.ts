import { defineConfig } from "drizzle-kit";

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
export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || "" },
  strict: true,
  verbose: true,
});
