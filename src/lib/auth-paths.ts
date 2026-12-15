/**
 * Where signing in starts and ends (ROO-65 · 32). No server code here: pages, the
 * browser and lib/session.ts share it.
 */

/** The sign-in page (ROO-67 · 34 builds it). */
export const SIGN_IN_PATH = "/sign-in";

/** The signed-in Home (ROO-27 · 40 builds it): where a signed-in person opening Sign in goes. */
export const HOME_PATH = "/home";

/** The query parameter Sign in reads to send the person back where they were. */
export const RETURN_PARAM = "next";

/**
 * A path on this site to send someone to after signing in, or HOME_PATH. Only a plain
 * path is taken ("/meals?x=1#y"): never another site ("//evil.example", "/\evil",
 * "https://…"), nor a control character a browser would quietly drop, nor the sign-in
 * page itself (a loop).
 */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || /^\/[/\\]/.test(value)) return HOME_PATH;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return HOME_PATH;
  let url: URL;
  try {
    url = new URL(value, "https://rootplate.invalid");
  } catch {
    return HOME_PATH;
  }
  if (url.origin !== "https://rootplate.invalid") return HOME_PATH;
  // Checked again after the URL is resolved: "/.//evil.example" resolves to "//evil...".
  if (/^\/[/\\]/.test(url.pathname)) return HOME_PATH;
  if (url.pathname === SIGN_IN_PATH || url.pathname.startsWith(`${SIGN_IN_PATH}/`)) {
    return HOME_PATH;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Sign in, then back to `returnTo` (a path on this site). */
export function signInHref(returnTo: string): string {
  const back = safeReturnPath(returnTo);
  return back === HOME_PATH
    ? SIGN_IN_PATH
    : `${SIGN_IN_PATH}?${new URLSearchParams({ [RETURN_PARAM]: back })}`;
}
