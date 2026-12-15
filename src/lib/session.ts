import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { isAPIError } from "better-auth/api";
import { errorResponse } from "@/lib/api-helpers";
import { auth } from "@/lib/auth";
import { safeReturnPath, signInHref } from "@/lib/auth-paths";

/**
 * The signed-in person, on the server (ROO-65 · 32). Every signed-in page and API route
 * checks here itself, close to its data: nothing in the browser decides who may see what.
 *
 * Reading the session reads the request, so with cacheComponents a page calls these
 * inside a <Suspense> boundary (outside one the build fails), never at a layout's top.
 */

/** What the app needs to know about the person: never the session token or password. */
export type SignedInUser = {
  id: string;
  email: string;
  name: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
};

/**
 * The person these request headers are signed in as, or null for a guest.
 *
 * A session is renewed (at most daily, lib/auth.ts) where its cookie can be written too:
 * in API routes (`renew`, signedInOnly) and /api/auth/get-session. A page can't set a
 * cookie, so it reads without renewing: renewing only the database row would leave the
 * cookie to expire on its first date while the row said it was still valid.
 */
export async function userFrom(
  requestHeaders: Headers,
  { renew = false }: { renew?: boolean } = {},
): Promise<SignedInUser | null> {
  const session = await (
    await auth()
  ).api.getSession({ headers: requestHeaders, query: { disableRefresh: !renew } });
  if (!session) return null;
  const { user } = session;
  return {
    id: user.id,
    email: user.email,
    name: user.name || null,
    emailVerified: user.emailVerified,
    // An additional field (lib/auth.ts), which the session's type leaves out.
    isAdmin: (user as { isAdmin?: unknown }).isAdmin === true,
  };
}

/** The person viewing this page, or null for a guest. */
export async function currentUser(): Promise<SignedInUser | null> {
  return userFrom(await headers());
}

/**
 * For a signed-in page: the person, or (for a guest) a redirect to Sign in that comes
 * back to `path`, the page's own path, after signing in.
 */
export async function requireUser(path: string): Promise<SignedInUser> {
  const user = await currentUser();
  if (!user) redirect(signInHref(path));
  return user;
}

/** For Sign in and Create account: a signed-in person goes on to `next`, or Home. */
export async function redirectIfSignedIn(next?: string | null): Promise<void> {
  if (await currentUser()) redirect(safeReturnPath(next));
}

/** The answer to a guest calling a signed-in API. */
export const SIGN_IN_FIRST = "Please sign in first.";

const signInFirst = () => NextResponse.json({ error: SIGN_IN_FIRST }, { status: 401 });

/**
 * For a signed-in API route: `{ user }`, or `{ denied }`, a response to return as it is
 * (401 for a guest; the usual error answer if the database can't say).
 */
export async function signedInOnly(
  req: Request,
): Promise<
  { user: SignedInUser; denied?: undefined } | { user?: undefined; denied: NextResponse }
> {
  try {
    const user = await userFrom(req.headers, { renew: true });
    if (user) return { user };
    return { denied: signInFirst() };
  } catch (err) {
    // A session ended just as it was being renewed (signed out in another tab): a guest.
    if (isAPIError(err) && err.statusCode === 401) return { denied: signInFirst() };
    return { denied: errorResponse(err) };
  }
}
