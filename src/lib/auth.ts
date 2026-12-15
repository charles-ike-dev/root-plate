import { and, eq, isNull } from "drizzle-orm";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { db, type Db } from "@/db";
import { limited } from "@/db/limited";
import { accounts, sessions, users, verifications } from "@/db/schema";
import { siteUrl } from "@/lib/seo";
import { GOOGLE_SIGN_IN_READY } from "@/lib/site";
import { serverKey } from "@/lib/server-key";

/**
 * Sign-in (ROO-65 · 32): Better Auth, on the app's own Postgres through Drizzle (the
 * users, sessions, accounts and verifications tables in src/db/schema.ts). Chosen over
 * Supabase Auth so people, their meals and their credits live in one database, the tests
 * run on the embedded one, and no other service holds the accounts (README: Sign-in).
 *
 * - Email and password, hashed with scrypt (Better Auth's default; never stored as
 *   typed). Google too once GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set.
 * - A session lasts SESSION_DAYS, renewed (at most daily) while it's used. Its cookie is
 *   HttpOnly and SameSite=Lax, and Secure (with the __Secure- prefix) in production.
 * - Its own rate limiter is off: app/api/auth counts in the database (authRateLimit),
 *   which holds across instances.
 * - Nothing is sent to Better Auth's telemetry.
 *
 * Read the signed-in person with lib/session.ts, not with this directly.
 */

export const SESSION_DAYS = 30;
const DAY_SECONDS = 24 * 60 * 60;

/** Hosts the site answers on, so links in emails and Google's return come back to it. */
function baseUrl() {
  const site = siteUrl();
  const allowedHosts = [site.host];
  // The site's www. or bare twin, whichever it isn't (a domain often answers on both).
  if (!["localhost", "127.0.0.1"].includes(site.hostname)) {
    allowedHosts.push(site.host.startsWith("www.") ? site.host.slice(4) : `www.${site.host}`);
  }
  // Vercel's own addresses for the deployment: production's, this deployment's (checked
  // before promoting or rolling back), and a preview's branch's.
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (process.env.VERCEL_ENV === "production" && production) allowedHosts.push(production);
  const deployment = process.env.VERCEL_URL?.trim();
  if (process.env.VERCEL_ENV === "production" && deployment) allowedHosts.push(deployment);
  // A branch's own alias (production's branch has one too).
  const branch = process.env.VERCEL_BRANCH_URL?.trim();
  if (process.env.VERCEL_ENV && branch) allowedHosts.push(branch);
  // Without a real address (development, the browser tests' build): this machine, any port.
  if (site.hostname === "localhost") allowedHosts.push("localhost:*", "127.0.0.1:*");
  return {
    allowedHosts,
    fallback: site.origin,
    protocol: site.protocol === "https:" ? ("https" as const) : ("http" as const),
  };
}

/**
 * Google, when ready (GOOGLE_SIGN_IN_READY in lib/site.ts, ROO-67) and its client is set
 * (Google Cloud: an OAuth client, README: Sign-in).
 */
function googleProvider() {
  if (!GOOGLE_SIGN_IN_READY) return undefined;
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return undefined;
  return { google: { clientId, clientSecret, prompt: "select_account" as const } };
}

function createAuth(database: Db) {
  return betterAuth({
    appName: "Rootplate",
    baseURL: baseUrl(),
    // Derived from ADMIN_TOKEN, like the app's other keys (lib/server-key.ts): changing
    // it signs everyone out.
    secret: serverKey("auth").toString("hex"),
    database: drizzleAdapter(database, {
      provider: "pg",
      usePlural: true,
      transaction: true,
      schema: { users, sessions, accounts, verifications },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // A new account may analyse at once and confirm its address later (ROO-66 · 33).
      // So sign-up says when an address already has an account (Better Auth answers 422),
      // as most sign-up forms do: hiding it would mean confirming before signing in, or
      // not signing in at sign-up. Limited per address and app-wide; ROO-66 may revisit.
      requireEmailVerification: false,
      revokeSessionsOnPasswordReset: true,
    },
    socialProviders: googleProvider(),
    session: { expiresIn: SESSION_DAYS * DAY_SECONDS, updateAge: DAY_SECONDS },
    account: { encryptOAuthTokens: true },
    user: {
      additionalFields: {
        // Never from a request (input: false): set by hand, or by the hooks below.
        isAdmin: { type: "boolean", required: false, defaultValue: false, input: false },
        emailVerifiedAt: { type: "date", required: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Google confirms the address itself.
          before: async (user) => ({
            data: { ...user, emailVerifiedAt: user.emailVerified ? new Date() : null },
          }),
        },
        update: {
          // A new address: its own confirmation time (now if it comes confirmed), never
          // the old address's.
          before: async (data) =>
            typeof data.email === "string" && typeof data.emailVerified === "boolean"
              ? { data: { ...data, emailVerifiedAt: data.emailVerified ? new Date() : null } }
              : undefined,
          // Keeps emailVerifiedAt in step with emailVerified: the first confirmation's
          // time (a later update repeating the flag keeps it), cleared if a new address
          // isn't confirmed yet.
          // Bounded like the app's other writes (limited); a failure is logged, never
          // failing the request whose change is already saved.
          after: async (user) => {
            const at = (user as { emailVerifiedAt?: Date | null }).emailVerifiedAt;
            try {
              if (user.emailVerified && !at) {
                await limited((tx) =>
                  tx
                    .update(users)
                    .set({ emailVerifiedAt: new Date() })
                    .where(and(eq(users.id, user.id), isNull(users.emailVerifiedAt))),
                );
              } else if (!user.emailVerified && at) {
                await limited((tx) =>
                  tx.update(users).set({ emailVerifiedAt: null }).where(eq(users.id, user.id)),
                );
              }
            } catch (err) {
              console.error("[auth] Could not note when an address was confirmed.", err);
            }
          },
        },
      },
      session: {
        create: {
          // No address or browser name with a session (the privacy policy keeps addresses
          // only scrambled, for a day).
          before: async (session) => ({
            data: { ...session, ipAddress: null, userAgent: null },
          }),
        },
      },
    },
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    // They hand a page Google's own tokens (decrypted): the app never calls Google's APIs.
    disabledPaths: ["/get-access-token", "/refresh-token"],
    advanced: {
      cookiePrefix: "rootplate",
      useSecureCookies: process.env.NODE_ENV === "production",
      database: { generateId: "uuid" },
      ipAddress: { disableIpTracking: true },
    },
    // Lets a Server Action that signs in or out set the cookie.
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

// Made on first use (the database connects then, so a build needs none). Per module copy:
// each holds the one shared connection (db()).
let pending: Promise<Auth> | undefined;

/** Better Auth, on the app's database. */
export function auth(): Promise<Auth> {
  if (!pending) {
    pending = db()
      .then(createAuth)
      .catch((err) => {
        pending = undefined; // try again on the next call
        throw err;
      });
  }
  return pending;
}
