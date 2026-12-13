/**
 * Kinnest: document file storage (IndexedDB).
 *
 * Uploaded files are kept as Blobs in IndexedDB, keyed by the document's id.
 * Their metadata (title, category, size…) lives in the main store.
 *
 * Signed in to a family, files are uploaded to the family's private cloud
 * folder and IndexedDB becomes a cache (keyed "<family id>/<document id>"),
 * so a file opened once opens instantly next time.
 *
 * Limits (documented in TECHNICAL_DOCUMENTATION.md):
 *  - Without an account, files stay in *this browser on this device* only.
 *  - Clearing site data in the browser deletes local (not cloud) files.
 *  - Browsers grant IndexedDB a share of free disk space; Kinnest also caps
 *    each file at MAX_FILE_SIZE to keep the app responsive.
 */

import { session, isCloud } from "./backend.js";

const DB_NAME = "kinnest-files";
const DB_VERSION = 1;
const STORE = "files";

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

export const ACCEPTED_TYPES = {
  "application/pdf": "PDF",
  "image/jpeg": "JPEG image",
  "image/png": "PNG image",
  "image/webp": "WebP image",
  "image/gif": "GIF image",
  "text/plain": "Text file",
  "application/msword": "Word document",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word document",
  "application/vnd.ms-excel": "Excel spreadsheet",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel spreadsheet",
};

export const ACCEPT_ATTRIBUTE = ".pdf,.jpg,.jpeg,.png,.webp,.gif,.txt,.doc,.docx,.xls,.xlsx";

let dbPromise = null;

function openDB() {
  if (!("indexedDB" in window)) return Promise.reject(new Error("File storage is not supported in this browser."));
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open file storage."));
    req.onblocked = () => reject(new Error("File storage is busy in another tab. Close other Kinnest tabs and try again."));
  });
  dbPromise.catch(() => (dbPromise = null));
  return dbPromise;
}

function tx(mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const store = t.objectStore(STORE);
        let result;
        Promise.resolve(fn(store)).then((r) => (result = r));
        t.oncomplete = () => resolve(result instanceof IDBRequest ? result.result : result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error("File operation was cancelled."));
      })
  );
}

/**
 * Check a file before upload. Returns an error message, or "" if valid.
 */
export function validateFile(file) {
  if (!file) return "Choose a file to upload.";
  if (file.size === 0) return "This file is empty.";
  if (file.size > MAX_FILE_SIZE) return `Files must be ${MAX_FILE_SIZE / 1024 / 1024} MB or smaller.`;
  const ext = file.name.split(".").pop().toLowerCase();
  const allowedExt = ACCEPT_ATTRIBUTE.replace(/\./g, "").split(",");
  if (!ACCEPTED_TYPES[file.type] && !allowedExt.includes(ext)) {
    return "This file type isn't supported. Use PDF, images, text, Word or Excel files.";
  }
  return "";
}

export const describeType = (mime, name = "") =>
  ACCEPTED_TYPES[mime] || (name.includes(".") ? `${name.split(".").pop().toUpperCase()} file` : "File");

export const isPreviewable = (mime = "") => mime.startsWith("image/") || mime === "application/pdf" || mime === "text/plain";

const local = {
  save: (key, blob) => tx("readwrite", (s) => s.put(blob, key)),
  get: (key) => tx("readonly", (s) => s.get(key)),
  delete: (key) => tx("readwrite", (s) => s.delete(key)),
  clear: () => tx("readwrite", (s) => s.clear()),
  deletePrefix: (prefix) => tx("readwrite", (s) => {
    const req = s.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if (String(cursor.key).startsWith(prefix)) cursor.delete();
      cursor.continue();
    };
  }),
};

const cloud = () => (isCloud() && session.backend && session.family ? { files: session.backend.files, fid: session.family.id } : null);
const cacheKey = (fid, id) => `${fid}/${id}`;

export async function saveFile(id, blob) {
  const c = cloud();
  if (!c) return local.save(id, blob);
  await c.files.upload(c.fid, id, blob);
  try { await local.save(cacheKey(c.fid, id), blob); } catch { /* the cache is optional */ }
}

export async function getFile(id) {
  const c = cloud();
  if (!c) return local.get(id);
  try {
    const cached = await local.get(cacheKey(c.fid, id));
    if (cached) return cached;
  } catch { /* fall through to the cloud */ }
  const blob = await c.files.download(c.fid, id);
  try { await local.save(cacheKey(c.fid, id), blob); } catch { /* ignore */ }
  return blob;
}

export async function deleteFile(id) {
  const c = cloud();
  if (!c) return local.delete(id);
  try { await local.delete(cacheKey(c.fid, id)); } catch { /* ignore */ }
  await c.files.remove(c.fid, [id]);
}

/** Delete every file: this browser's, or, signed in, the whole family's. */
export async function clearFiles() {
  const c = cloud();
  if (!c) return local.clear();
  try { await local.deletePrefix(`${c.fid}/`); } catch { /* ignore */ }
  await c.files.removeAll(c.fid);
}

/** Forget cached copies of a family's files on this device (used when signing out). */
export const forgetCachedFiles = (fid) => local.deletePrefix(`${fid}/`).catch(() => {});

/** Rough usage estimate for the settings page (null if unsupported). */
export async function estimateStorage() {
  if (!navigator.storage?.estimate) return null;
  try {
    const { usage, quota } = await navigator.storage.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}
