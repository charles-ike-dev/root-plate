/**
 * Runs once when the server starts, before it handles any request (Next.js
 * instrumentation). The Node.js-only checks live in their own module, imported only in
 * that runtime (this file is also built for the Edge runtime).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { checkAdminKey } = await import("./lib/startup-checks");
  checkAdminKey();
}
