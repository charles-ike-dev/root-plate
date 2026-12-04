import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// On Windows, a shell can report the drive as "e:" while Node resolves modules on "E:".
// Vitest then loads two copies of itself and every test fails, so the root always
// uses an uppercase drive letter.
const root = fileURLToPath(new URL(".", import.meta.url)).replace(/^[a-z]:/, (d) =>
  d.toUpperCase(),
);

export default defineConfig({
  root,
  resolve: {
    alias: { "@": `${root}src` },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    // Tests must never reach the real Anthropic API, nor a real database: each test file
    // gets its own empty Postgres in memory (src/db/index.ts).
    env: { ANTHROPIC_API_KEY: "", DATABASE_URL: "pglite:memory" },
    restoreMocks: true,
    unstubEnvs: true,
  },
});
