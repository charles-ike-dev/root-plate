import { sql } from "drizzle-orm";
import { db, type Db } from "@/db";

/**
 * Database work with limits, shared by every store (corrections, rate limits): a short
 * transaction where no statement or lock wait takes over 5 s, a time limit for reads, and
 * how to tell a database that can't be reached from one statement failing.
 */

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Runs database work in a short transaction where no statement or lock wait takes over
 * 5 s. A stuck query then gives its connection back within seconds, so a stalled
 * database can't hold the pool's connections and leave every later request waiting.
 */
export async function limited<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  return (await db()).transaction(async (tx) => {
    // Both limits in one round trip (true: for this transaction only).
    await tx.execute(
      sql`select set_config('statement_timeout', '5s', true), set_config('lock_timeout', '5s', true)`,
    );
    return work(tx);
  });
}

/** The code on our own "the database didn't answer" errors. */
const NO_ANSWER = "DB_NO_ANSWER";

/**
 * A read that gives up after `ms`: the caller moves on (the query is still bounded by
 * `limited`). Never used for a write, which could still commit after being given up on.
 */
export async function within<T>(ms: number, work: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          Object.assign(new Error(`The database didn't answer in ${ms} ms.`), { code: NO_ANSWER }),
        ),
      ms,
    );
  });
  try {
    return await Promise.race([work(), late]);
  } finally {
    clearTimeout(timer);
  }
}

const codesOf = (err: unknown) =>
  [err, (err as { cause?: unknown } | null)?.cause]
    .map((e) => (e as { code?: unknown } | null)?.code)
    .filter((c): c is string => typeof c === "string");

/**
 * Whether an error means the database can't be reached at all, so the next statement
 * would fail too: a connection error (SQLSTATE class 08, a server shutting down or
 * starting, too many connections, postgres.js's connection codes, a network error), the
 * database failing to open (DB_CONNECT), or our own no-answer limit. Codes only: an
 * error's message can hold the user's text.
 */
export function isConnectionError(err: unknown): boolean {
  return codesOf(err).some((c) =>
    /^(08|57P0[123]|53300|CONNECT|CONNECTION_|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EHOSTUNREACH|ENETUNREACH|EPIPE|DB_CONNECT$|DB_NO_ANSWER$)/.test(
      c,
    ),
  );
}

/** A statement or lock timeout: the database is up, but too slow or busy right now. */
export const isTimeoutError = (err: unknown) =>
  codesOf(err).some((c) => c === "57014" || c === "55P03");
