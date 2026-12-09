/**
 * A history state without Next.js's own keys. Next's patched `history.replaceState` and
 * `pushState` skip their router update for a state that carries them, so a URL written
 * with Next's keys still in the state would change the address bar but not the router's
 * own idea of it (which it later writes back). Written without them, the router takes
 * the new address too.
 */
export function withoutNextKeys(state: unknown): Record<string, unknown> {
  const rest = { ...(state as Record<string, unknown> | null) };
  delete rest.__NA;
  delete rest.__PRIVATE_NEXTJS_INTERNALS_TREE;
  return rest;
}
