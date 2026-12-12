/**
 * Kinnest: document file storage (IndexedDB).
 *
 * Uploaded files are kept as Blobs in IndexedDB, keyed by the document's id.
 * Their metadata (title, category, size…) lives in the main store.
 *
 * Limits (documented in TECHNICAL_DOCUMENTATION.md):
 *  - Files stay in *this browser on this device* only; they are not synced.
 *  - Clearing site data in the browser deletes them.
 *  - Browsers grant IndexedDB a share of free disk space; Kinnest also caps
 *    each file at MAX_FILE_SIZE to keep the app responsive.
 */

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

export const saveFile = (id, blob) => tx("readwrite", (s) => s.put(blob, id));
export const getFile = (id) => tx("readonly", (s) => s.get(id));
export const deleteFile = (id) => tx("readwrite", (s) => s.delete(id));
export const clearFiles = () => tx("readwrite", (s) => s.clear());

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
