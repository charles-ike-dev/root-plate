import { defineConfig } from "drizzle-kit";
import { loadEnvFiles } from "./src/db/env";
import { isTransactionPooler, migrationUrl, withTls } from "./src/db/url";

// drizzle-kit doesn't read Next's env files.
loadEnvFiles();

/**
 * Migrations (`npm run db:generate` writes them to drizzle/, `npm run db:migrate` applies
 * them). They run over DIRECT_URL when set: Supabase's direct or Session-mode connection,
 * as the Transaction-mode pooler in DATABASE_URL can't run them.
 */
const url = withTls(migrationUrl());
// Only the commands that talk to a database need one: say what's missing, not fail vaguely.
const needsDatabase = ["migrate", "push", "pull", "introspect", "studio"].some((command) =>
  process.argv.includes(command),
);
if (!url && needsDatabase) {
  console.error("DATABASE_URL is not set: see .env.example and the README (Database).");
  process.exit(1);
}
if (needsDatabase && !process.env.DIRECT_URL && isTransactionPooler(url)) {
  console.warn(
    "Running over Supabase's Transaction pooler (port 6543), which can't run migrations " +
      "reliably: set DIRECT_URL to the Session pooler or direct connection (.env.example).",
  );
}

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
