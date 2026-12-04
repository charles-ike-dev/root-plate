import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/db";
import { importCorrections } from "@/db/import-corrections";
import { corrections } from "@/db/schema";

// The old data/corrections.json, as the file store wrote it (and as it was before the
// review step: no status).
const fromFile = [
  {
    id: "2f1c9a7e-3b4d-4e5f-8a6b-7c8d9e0f1a2b",
    original: "Tomato soup",
    corrected: "Harira",
    context: "red soup",
    createdAt: "2026-11-01T10:00:00.000Z",
    status: "pending",
  },
  {
    id: "1",
    original: "Pancake",
    corrected: "Msemen",
    context: "",
    createdAt: "2026-10-01T09:00:00.000Z",
  },
  { original: "Broken" }, // no date or correction: left out
  // A damaged status is never approved unseen (left out); a NUL goes, as when sent.
  {
    original: "Stew",
    corrected: "Tagine",
    createdAt: "2026-10-02T09:00:00.000Z",
    status: "Pending",
  },
  { original: "Rice", corrected: "Couscous\u0000", createdAt: "2026-10-03T09:00:00.000Z" },
];

describe("importing corrections from the old JSON file", () => {
  beforeEach(async () => {
    await (await db()).delete(corrections);
  });

  it("moves each one as it was, approving those from before the review step", async () => {
    expect(await importCorrections(await db(), fromFile)).toEqual({
      added: 3,
      skipped: 0,
      invalid: 2,
      clashes: 0,
    });
    const rows = await (await db()).select().from(corrections).orderBy(corrections.createdAt);
    expect(rows.map((r) => [r.original, r.corrected, r.status, r.createdAt.toISOString()])).toEqual(
      [
        ["Pancake", "Msemen", "approved", "2026-10-01T09:00:00.000Z"],
        ["Rice", "Couscous", "approved", "2026-10-03T09:00:00.000Z"],
        ["Tomato soup", "Harira", "pending", "2026-11-01T10:00:00.000Z"],
      ],
    );
    expect(rows[2].id).toBe(fromFile[0].id);
  });

  it("reports an id another correction already has, rather than calling it a duplicate", async () => {
    await importCorrections(await db(), fromFile);
    const clash = { ...fromFile[0], corrected: "Something else" };
    expect(await importCorrections(await db(), [clash])).toEqual({
      added: 0,
      skipped: 0,
      invalid: 0,
      clashes: 1,
    });
  });

  it("adds nothing twice, however often it runs", async () => {
    await importCorrections(await db(), fromFile);
    expect(await importCorrections(await db(), fromFile)).toEqual({
      added: 0,
      skipped: 3,
      invalid: 2,
      clashes: 0,
    });
    expect(await (await db()).select().from(corrections)).toHaveLength(3);
  });
});
