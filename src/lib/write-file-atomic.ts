import { promises as fs } from "fs";
import path from "path";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Writes a file whole or not at all: a temporary file, then renamed over it, so a crash
 * mid-write can't leave a cut-off file and a reader never sees it empty or half-written.
 * On Windows the rename can fail for a moment while antivirus or the indexer holds a
 * file, so it is retried, and the temporary file is removed if it still fails. If the
 * process is killed between the write and the rename, a *.tmp file is left beside it;
 * it is harmless and can be deleted. (The database move in ROO-21/22 ends this.)
 */
export async function writeFileAtomic(file: string, text: string) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, text);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
  for (let attempt = 0; ; attempt++) {
    try {
      await fs.rename(tmp, file);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      const windowsLock =
        process.platform === "win32" && (code === "EPERM" || code === "EACCES" || code === "EBUSY");
      if (attempt < 5 && windowsLock) {
        await sleep(20 * 2 ** attempt);
        continue;
      }
      await fs.rm(tmp, { force: true }).catch(() => {});
      throw err;
    }
  }
}
