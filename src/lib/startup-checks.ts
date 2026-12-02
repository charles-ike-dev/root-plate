import { adminKeyProblem } from "./admin";

/**
 * In production the server refuses to start without a usable admin key: it logs why
 * and exits, so a deploy missing ADMIN_TOKEN fails loudly at once (the admin routes
 * would refuse everyone anyway; this makes the mistake visible). In development it
 * only warns. Node.js only (see src/instrumentation.ts).
 */
export function checkAdminKey() {
  const problem = adminKeyProblem();
  if (!problem) return;
  if (process.env.NODE_ENV !== "production") return console.warn(`[admin] ${problem}`);
  console.error(`[admin] Not starting: ${problem}`);
  process.exit(1);
}
