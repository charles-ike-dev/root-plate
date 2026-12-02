/**
 * Runs once when the server starts, before it handles any request (Next.js
 * instrumentation). In production, without a usable admin key, this throws: Next.js
 * then answers every request with an error (the reason goes to the server log), so
 * the app is never served with an admin page anyone could guess into.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { adminKeyProblem } = await import("./lib/admin");
  const problem = adminKeyProblem();
  if (!problem) return;
  if (process.env.NODE_ENV === "production") throw new Error(problem);
  console.warn(`[admin] ${problem}`);
}
