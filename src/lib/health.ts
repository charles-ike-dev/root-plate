import { sql } from "drizzle-orm";
import { limited, within } from "@/db/limited";
import { adminKeyProblem } from "./admin";
import { photoStorageProblem } from "./photo-storage";
import { databaseProblem, settingProblems } from "./startup-checks";

/**
 * The health report (ROO-122), for the host's checks and uptime monitors: whether this
 * server has every required setting and can reach its database. The problems name
 * settings, so only the admin sees them (/api/health); everyone else sees ok or not.
 */
export type Health = { ok: boolean; problems: string[] };

/**
 * How long the database may take to answer the check, opening included: a cold
 * serverless instance connects first (TLS to the pooler).
 */
const DB_CHECK_MS = 8000;
/** How long a report is reused, so a flood of checks is one database query per instance. */
const REUSE_MS = 30_000;

type State = { at: number; report?: Promise<Health>; dbQuery?: Promise<unknown> };
const S = ((globalThis as { __rootplateHealth?: State }).__rootplateHealth ??= { at: 0 });

async function check(): Promise<Health> {
  const problems = [
    ...settingProblems(),
    adminKeyProblem(),
    databaseProblem(),
    photoStorageProblem(),
  ].filter((p): p is string => !!p);
  if (databaseProblem()) return { ok: false, problems };
  // One query at a time, which checks made meanwhile share: `within` stops waiting, but a
  // stalled query keeps its connection, so a query per check would fill the pool.
  const query = (S.dbQuery ??= limited((tx) => tx.execute(sql`select 1`)).finally(() => {
    S.dbQuery = undefined;
  }));
  try {
    await within(DB_CHECK_MS, () => query);
  } catch (err) {
    console.error("[health] The database didn't answer:", err);
    problems.push("The database can't be reached (see the server log).");
  }
  return { ok: problems.length === 0, problems };
}

/** The report, reused for REUSE_MS unless `fresh` (the admin asking). */
export function health(fresh = false): Promise<Health> {
  if (fresh || !S.report || Date.now() - S.at > REUSE_MS) {
    S.at = Date.now();
    S.report = check();
  }
  return S.report;
}
