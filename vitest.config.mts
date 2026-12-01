import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Tests must never reach the real Anthropic API.
    env: { ANTHROPIC_API_KEY: "" },
    restoreMocks: true,
    unstubEnvs: true,
  },
});
