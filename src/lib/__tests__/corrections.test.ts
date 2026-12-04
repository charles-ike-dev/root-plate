import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addCorrection,
  deleteCorrection,
  listCorrections,
  relevantCorrections,
  setCorrectionStatus,
  type Correction,
} from "@/lib/corrections";

// Every test works in its own temporary folder, never in the real data/corrections.json.
let dir: string;
const file = () => path.join(dir, "data", "corrections.json");

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "rootplate-corrections-"));
  vi.spyOn(process, "cwd").mockReturnValue(dir);
});

afterEach(async () => {
  vi.useRealTimers();
  await fs.rm(dir, { recursive: true, force: true });
});

async function writeAll(all: Partial<Correction>[]) {
  await fs.mkdir(path.dirname(file()), { recursive: true });
  await fs.writeFile(file(), JSON.stringify(all));
}

async function approved(original: string, corrected: string, context = "") {
  const c = (await addCorrection({ original, corrected, context }))!;
  await setCorrectionStatus(c.id, "approved");
  return c;
}

describe("corrections store", () => {
  it("uses the temporary folder", async () => {
    await addCorrection({ original: "a", corrected: "b", context: "" });
    await expect(fs.access(file())).resolves.toBeUndefined();
  });

  it("returns an empty list when there is no file yet", async () => {
    expect(await listCorrections()).toEqual([]);
  });

  it("saves new corrections as pending", async () => {
    const c = await addCorrection({ original: "Soup", corrected: "Harira", context: "red soup" });
    expect(c).toMatchObject({ original: "Soup", corrected: "Harira", status: "pending" });
    expect(c!.id).toBeTruthy();
    expect(await listCorrections()).toEqual([c]);
  });

  it("refuses to read a damaged file, and never overwrites it", async () => {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), '[{"id":"1","original":"a","corr');
    await expect(listCorrections()).rejects.toThrow();
    await expect(addCorrection({ original: "x", corrected: "y", context: "" })).rejects.toThrow();
    expect(await fs.readFile(file(), "utf8")).toBe('[{"id":"1","original":"a","corr');
  });

  it("treats an empty file as no corrections, and saves over it", async () => {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), "  \n");
    expect(await listCorrections()).toEqual([]);
    expect(await addCorrection({ original: "a", corrected: "b", context: "" })).not.toBeNull();
    expect(await listCorrections()).toHaveLength(1);
  });

  it("reads a file saved with a byte-order mark", async () => {
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(
      file(),
      '\uFEFF[{"id":"1","original":"a","corrected":"b","context":"","createdAt":"2026-01-01T00:00:00Z"}]',
    );
    expect(await listCorrections()).toHaveLength(1);
  });

  it("removes the temporary file when the write itself fails", async () => {
    vi.spyOn(fs, "writeFile").mockRejectedValue(
      Object.assign(new Error("no space"), { code: "ENOSPC" }),
    );
    await expect(addCorrection({ original: "a", corrected: "b", context: "" })).rejects.toThrow(
      "no space",
    );
    expect(await fs.readdir(path.dirname(file()))).toEqual([]);
  });

  it("leaves no temporary files behind after saving", async () => {
    await addCorrection({ original: "a", corrected: "b", context: "" });
    await addCorrection({ original: "c", corrected: "d", context: "" });
    expect(await fs.readdir(path.dirname(file()))).toEqual(["corrections.json"]);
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

  it("retries the rename when Windows briefly locks the file", async () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    Object.defineProperty(process, "platform", { value: "win32" });
    try {
      const real = fs.rename.bind(fs);
      const busy = Object.assign(new Error("busy"), { code: "EPERM" });
      const rename = vi
        .spyOn(fs, "rename")
        .mockRejectedValueOnce(busy)
        .mockImplementation((a, b) => real(a, b));
      expect(await addCorrection({ original: "a", corrected: "b", context: "" })).not.toBeNull();
      expect(rename).toHaveBeenCalledTimes(2);
      expect(await listCorrections()).toHaveLength(1);
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
  });

  it("does not retry a permission error outside Windows", async () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    Object.defineProperty(process, "platform", { value: "linux" });
    try {
      const rename = vi
        .spyOn(fs, "rename")
        .mockRejectedValue(Object.assign(new Error("read-only"), { code: "EACCES" }));
      await expect(addCorrection({ original: "a", corrected: "b", context: "" })).rejects.toThrow(
        "read-only",
      );
      expect(rename).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
  });

  it("removes the temporary file when the save fails for good", async () => {
    vi.spyOn(fs, "rename").mockRejectedValue(Object.assign(new Error("disk"), { code: "EIO" }));
    await expect(addCorrection({ original: "a", corrected: "b", context: "" })).rejects.toThrow(
      "disk",
    );
    expect(await fs.readdir(path.dirname(file()))).toEqual([]);
  });

  it("treats corrections saved before the review step as approved", async () => {
    await writeAll([
      { id: "1", original: "a", corrected: "b", context: "", createdAt: "2026-01-01T00:00:00Z" },
    ]);
    expect((await listCorrections())[0].status).toBe("approved");
  });

  it("approves, and deletes, by id", async () => {
    const c = (await addCorrection({ original: "a", corrected: "b", context: "" }))!;
    expect(await setCorrectionStatus(c.id, "approved")).toBe(true);
    expect((await listCorrections())[0].status).toBe("approved");
    expect(await setCorrectionStatus("missing", "approved")).toBe(false);

    expect(await deleteCorrection(c.id)).toBe(true);
    expect(await deleteCorrection(c.id)).toBe(false);
    expect(await listCorrections()).toEqual([]);
  });

  it("refuses new corrections once 500 are waiting for review", async () => {
    await writeAll(
      Array.from({ length: 500 }, (_, i) => ({
        id: String(i),
        original: `o${i}`,
        corrected: `c${i}`,
        context: "",
        createdAt: "2026-01-01T00:00:00Z",
        status: "pending" as const,
      })),
    );
    expect(await addCorrection({ original: "x", corrected: "y", context: "" })).toBeNull();
  });

  it("still accepts corrections when 500 exist but some are approved", async () => {
    await writeAll(
      Array.from({ length: 500 }, (_, i) => ({
        id: String(i),
        original: `o${i}`,
        corrected: `c${i}`,
        context: "",
        createdAt: "2026-01-01T00:00:00Z",
        status: i === 0 ? ("approved" as const) : ("pending" as const),
      })),
    );
    expect(await addCorrection({ original: "x", corrected: "y", context: "" })).not.toBeNull();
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

  it("returns nothing, without throwing, when the file is damaged", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), "not json");
    expect(await relevantCorrections("soup")).toEqual([]);
    expect(log).toHaveBeenCalled();
  });

  it("returns nothing, without throwing, when an entry is malformed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await writeAll([{ id: "1" }]);
    expect(await relevantCorrections("soup")).toEqual([]);
  });

  it("returns at most the limit", async () => {
    for (let i = 0; i < 5; i++) await approved(`o${i}`, `c${i}`);
    expect(await relevantCorrections("", 3)).toHaveLength(3);
  });
});
