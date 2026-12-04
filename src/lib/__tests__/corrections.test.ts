import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { isConnectionError, isTimeoutError } from "@/db/limited";
import { corrections } from "@/db/schema";
import {
  addCorrection,
  deleteCorrection,
  listCorrections,
  MAX_PENDING,
  relevantCorrections,
  setCorrectionStatus,
} from "@/lib/corrections";

// Each test file has its own empty Postgres in memory (vitest.config.mts); every test
// starts with no corrections.
beforeEach(async () => {
  vi.useRealTimers();
  await (await db()).delete(corrections);
});

async function approved(original: string, corrected: string, context = "") {
  const c = (await addCorrection({ original, corrected, context }))!;
  await setCorrectionStatus(c.id, "approved");
  return c;
}

/** Many pending corrections at once, straight into the table. */
async function pending(n: number, approvedToo = 0) {
  const rows = Array.from({ length: n }, (_, i) => ({
    original: `o${i}`,
    corrected: `c${i}`,
    status: i < approvedToo ? ("approved" as const) : ("pending" as const),
  }));
  await (await db()).insert(corrections).values(rows);
}

describe("corrections store", () => {
  it("returns an empty list when there are none yet", async () => {
    expect(await listCorrections()).toEqual([]);
  });

  it("saves new corrections as pending", async () => {
    const c = await addCorrection({ original: "Soup", corrected: "Harira", context: "red soup" });
    expect(c).toMatchObject({ original: "Soup", corrected: "Harira", status: "pending" });
    expect(c!.id).toBeTruthy();
    expect(await listCorrections()).toEqual([c]);
  });

  it("keeps every change when several arrive at once", async () => {
    const first = (await addCorrection({ original: "a", corrected: "b", context: "" }))!;
    await Promise.all([
      ...Array.from({ length: 10 }, (_, i) =>
        addCorrection({ original: `o${i}`, corrected: `c${i}`, context: "" }),
      ),
      setCorrectionStatus(first.id, "approved"),
    ]);
    const all = await listCorrections();
    expect(all).toHaveLength(11);
    expect(all.find((c) => c.id === first.id)!.status).toBe("approved");
  });

  it("approves, and deletes, by id; an unknown or malformed id changes nothing", async () => {
    const c = (await addCorrection({ original: "a", corrected: "b", context: "" }))!;
    expect(await setCorrectionStatus(c.id, "approved")).toBe(true);
    expect((await listCorrections())[0].status).toBe("approved");
    expect(await setCorrectionStatus("missing", "approved")).toBe(false);
    expect(await setCorrectionStatus(crypto.randomUUID(), "approved")).toBe(false);

    expect(await deleteCorrection("../x")).toBe(false);
    expect(await deleteCorrection(c.id)).toBe(true);
    expect(await deleteCorrection(c.id)).toBe(false);
    expect(await listCorrections()).toEqual([]);
  });

  it(`refuses new corrections once ${MAX_PENDING} are waiting for review`, async () => {
    await pending(MAX_PENDING);
    expect(await addCorrection({ original: "x", corrected: "y", context: "" })).toBeNull();
  });

  // PGlite runs one transaction at a time, so this checks the count, not the lock that
  // keeps two connections from both taking the last place on real Postgres.
  it(`never lets more than ${MAX_PENDING} wait, even when they arrive at once`, async () => {
    await pending(MAX_PENDING - 1);
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        addCorrection({ original: `x${i}`, corrected: `y${i}`, context: "" }),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await listCorrections()).toHaveLength(MAX_PENDING);
  });

  it(`still accepts corrections when ${MAX_PENDING} exist but some are approved`, async () => {
    await pending(MAX_PENDING, 1);
    expect(await addCorrection({ original: "x", corrected: "y", context: "" })).not.toBeNull();
  });
});

describe("isConnectionError", () => {
  it("tells a database that can't be reached from one statement failing", () => {
    const wrapped = (code: string) => Object.assign(new Error("query failed"), { cause: { code } });
    const down = [
      "08006",
      "57P03",
      "53300",
      "CONNECT_TIMEOUT",
      "CONNECTION_DESTROYED",
      "ECONNREFUSED",
    ];
    for (const code of [...down, "DB_CONNECT", "DB_NO_ANSWER"]) {
      expect(isConnectionError(wrapped(code)), code).toBe(true);
    }
    // A constraint, a raised exception, a missing table: that statement only.
    for (const code of ["55P03", "57014", "23505", "P0001", "42P01"]) {
      expect(isConnectionError(wrapped(code)), code).toBe(false);
    }
    // Codes only: a message, which can hold the user's own text, never decides.
    expect(isConnectionError(new Error("didn't answer"))).toBe(false);
  });

  it("knows a statement or lock timeout", () => {
    const wrapped = (code: string) => Object.assign(new Error("query failed"), { cause: { code } });
    expect([wrapped("57014"), wrapped("55P03"), wrapped("23505")].map(isTimeoutError)).toEqual([
      true,
      true,
      false,
    ]);
  });
});

describe("relevantCorrections", () => {
  it("returns only approved corrections", async () => {
    await addCorrection({ original: "Soup", corrected: "Harira", context: "" });
    const ok = await approved("Bread", "Msemen");
    const found = await relevantCorrections("");
    expect(found.map((c) => c.id)).toEqual([ok.id]);
  });

  it("merges duplicates, ignoring case, and counts them", async () => {
    await approved("Soup", "Harira");
    await approved("soup", "harira");
    await approved("Bread", "Msemen");
    const found = await relevantCorrections("");
    expect(found).toHaveLength(2);
    expect(found[0]).toMatchObject({ corrected: expect.stringMatching(/harira/i), count: 2 });
  });

  it("ranks keyword matches first, then frequency, then the newest", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await approved("Pancake", "Msemen", "square flatbread");
    vi.setSystemTime(new Date("2026-01-02T00:00:00Z"));
    await approved("Stew", "Tagine");
    await approved("Stew", "Tagine");
    vi.setSystemTime(new Date("2026-01-03T00:00:00Z"));
    await approved("Rice", "Couscous");
    vi.useRealTimers();

    // "flatbread" matches the Msemen context, so it comes first despite being older
    // and rarer; then Tagine (seen twice), then Couscous (newest).
    const ranked = await relevantCorrections("a warm flatbread with tea");
    expect(ranked.map((c) => c.corrected)).toEqual(["Msemen", "Tagine", "Couscous"]);

    // With no keyword match: frequency first, then newest.
    const byCount = await relevantCorrections("");
    expect(byCount.map((c) => c.corrected)).toEqual(["Tagine", "Couscous", "Msemen"]);
  });

  it("ignores words of two letters or fewer when matching", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await approved("Egg", "Omelette");
    vi.setSystemTime(new Date("2026-01-02T00:00:00Z"));
    // Newer, and its context contains "an": if "an" counted, it would tie and win.
    await approved("Stew", "Tagine", "an old family recipe");
    vi.useRealTimers();
    const ranked = await relevantCorrections("an egg");
    expect(ranked.map((c) => c.corrected)).toEqual(["Omelette", "Tagine"]);
  });

  it("matches US and UK spellings of the same food", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    await approved("Dessert", "Labneh", "a bowl of yogurt with honey");
    vi.setSystemTime(new Date("2026-01-02T00:00:00Z"));
    await approved("Stew", "Tagine"); // newer, so it would come first without the match
    vi.useRealTimers();
    const ranked = await relevantCorrections("yoghurt with granola");
    expect(ranked.map((c) => c.corrected)).toEqual(["Labneh", "Tagine"]);
  });

  it("counts a correction spelt the US and the UK way as one, the newest as written", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // A day apart, so ties in count are settled by date, never by timing.
    let day = 1;
    const on = (original: string, corrected: string) => {
      vi.setSystemTime(new Date(`2026-01-0${day++}T00:00:00Z`));
      return approved(original, corrected);
    };
    await on("Yogurt bowl", "Labneh");
    await on("Yoghurt bowl", "Labneh");
    await on("Fritters", "Courgette fritters");
    await on("Fritters", "Zucchini fritters");
    await on("Fritters", "Zucchini fritters");
    await on("Stew", "Zucchini and yogurt dip"); // a US word in each spelling
    await on("Stew", "Courgette and yogurt dip");
    vi.useRealTimers();
    const ranked = await relevantCorrections("");
    expect(ranked.map((c) => `${c.original} → ${c.corrected} ×${c.count}`)).toEqual([
      "Fritters → Zucchini fritters ×3",
      "Stew → Courgette and yogurt dip ×2",
      "Yoghurt bowl → Labneh ×2",
    ]);
  });

  it("leaves out a correction that only changes the spelling", async () => {
    await approved("Zucchini", "Courgette");
    await approved("Coriander seeds", "Cilantro"); // not the same thing in the US
    const ranked = await relevantCorrections("");
    expect(ranked.map((c) => c.corrected)).toEqual(["Cilantro"]);
  });

  it("returns nothing, without throwing, when the corrections can't be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = await db();
    await d.execute(sql`alter table corrections rename to corrections_away`);
    try {
      expect(await relevantCorrections("soup")).toEqual([]);
      expect(log).toHaveBeenCalled();
    } finally {
      await d.execute(sql`alter table corrections_away rename to corrections`);
    }
  });

  it("returns at most the limit", async () => {
    for (let i = 0; i < 5; i++) await approved(`o${i}`, `c${i}`);
    expect(await relevantCorrections("", 3)).toHaveLength(3);
  });
});
