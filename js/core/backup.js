/**
 * Kinnest: backup export / import (JSON).
 */

import * as store from "./store.js";
import { downloadBlob, readFileAsText } from "./utils.js";
import { todayISO } from "./format.js";
import { toast } from "../ui/toast.js";

const MAX_IMPORT_SIZE = 5 * 1024 * 1024;

export function exportBackup() {
  try {
    const data = store.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    downloadBlob(blob, `kinnest-backup-${todayISO()}.json`);
    store.recordActivity("Exported a backup of family data", "download");
    toast.success("Backup downloaded. Document files are not included.", { title: "Export complete" });
  } catch (err) {
    console.error(err);
    toast.error("The backup could not be created.");
  }
}

/**
 * Read and check a backup file without changing anything.
 * Returns the parsed payload and per-collection record counts, so the caller
 * can show what will be restored before asking the user to confirm.
 */
export async function readBackup(file) {
  if (!file) throw new Error("Choose a backup file.");
  if (!/\.json$/i.test(file.name) && file.type !== "application/json") throw new Error("Choose a .json backup file exported from Kinnest.");
  if (file.size > MAX_IMPORT_SIZE) throw new Error("This file is too large to be a Kinnest backup.");
  let payload;
  try {
    payload = JSON.parse(await readFileAsText(file));
  } catch {
    throw new Error("This file isn't valid JSON.");
  }
  const counts = store.validateBackup(payload);
  return { payload, counts };
}

/** Validate and import a backup file. Resolves with counts, rejects with a friendly Error. */
export async function importBackup(file) {
  const { payload } = await readBackup(file);
  return store.importData(payload);
}
