/**
 * Kinnest: keeps this device's copy of a family in step with the cloud.
 *
 * How it works
 *   - The store stays the single, synchronous source of truth for the pages.
 *   - sync.js remembers what the server last confirmed for every record
 *     (the "shadow"). After any local change it diffs the store against the
 *     shadow and pushes only what differs. This catches every kind of write
 *     (add, edit, delete, batch, import, clear) without touching the pages.
 *   - Changes made by other family members arrive live and are applied with
 *     store.applyRemote(), which redraws the pages that show them.
 *   - Offline? Changes stay saved on this device and in a small outbox, and
 *     are sent when the connection returns, including after a reload.
 *   - Conflicts are resolved per record: the most recent save wins.
 */

import * as store from "./store.js";
import { session, setSession } from "./backend.js";

const PUSH_DELAY = 400;
const RETRY_DELAY = 8000;
const SETTINGS_DELAY = 800;

let fid = null;
let backend = null;
let unsubscribeStore = null;
let unsubscribeRemote = null;
let pushTimer = null;
let settingsTimer = null;
let retryTimer = null;
let pushing = false;
let started = false;
const shadow = new Map(); // "collection/id" → { ref, json }

const keyOf = (c, id) => `${c}/${id}`;
const outboxKey = () => `kinnest.outbox.${session.user?.id}.${fid}`;

function readOutbox() {
  try {
    const v = JSON.parse(localStorage.getItem(outboxKey()) || "null");
    return { keys: Array.isArray(v?.keys) ? v.keys : [], settings: Boolean(v?.settings) };
  } catch {
    return { keys: [], settings: false };
  }
}
function writeOutbox(keys, settings) {
  try {
    if (!keys.length && !settings) localStorage.removeItem(outboxKey());
    else localStorage.setItem(outboxKey(), JSON.stringify({ keys, settings }));
  } catch { /* storage full: the in-memory diff still retries */ }
}

function status(sync) {
  if (session.sync !== sync) setSession({ sync });
}

/* ------------------------------------------------------------ Diffing --- */

function remember(collection, record) {
  shadow.set(keyOf(collection, record.id), { ref: record, json: JSON.stringify(record) });
}

/** Records that differ from what the server has, and ones deleted here. */
function diff() {
  const upserts = [];
  const deletes = [];
  const present = new Set();
  const state = store.getState();
  for (const c of store.COLLECTIONS) {
    for (const record of state[c]) {
      const key = keyOf(c, record.id);
      present.add(key);
      const known = shadow.get(key);
      if (known?.ref === record) continue;
      const json = JSON.stringify(record);
      if (known?.json === json) {
        known.ref = record; // same content, new object (e.g. reloaded from another tab)
        continue;
      }
      upserts.push({ collection: c, id: record.id, data: record, json });
    }
  }
  for (const key of shadow.keys()) {
    if (present.has(key)) continue;
    const slash = key.indexOf("/");
    deletes.push({ collection: key.slice(0, slash), id: key.slice(slash + 1) });
  }
  return { upserts, deletes };
}

function familySettingsPayload() {
  return store.pickFamilySettings(store.getSettings());
}

/* ------------------------------------------------------------ Pushing --- */

function schedulePush(delay = PUSH_DELAY) {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(push, delay);
}

async function push() {
  if (!started) return;
  if (pushing) return schedulePush();
  const { upserts, deletes } = diff();
  writeOutbox([...upserts.map((u) => keyOf(u.collection, u.id)), ...deletes.map((d) => keyOf(d.collection, d.id))], readOutbox().settings);
  if (!upserts.length && !deletes.length) {
    if (session.sync === "syncing") status("synced");
    return;
  }
  if (!navigator.onLine) {
    status("offline"); // kept in the outbox; sent by the "online" handler
    return;
  }
  pushing = true;
  status("syncing");
  const target = fid;
  try {
    await backend.data.push(target, upserts.map(({ collection, id, data }) => ({ collection, id, data })), deletes);
    if (target !== fid) return;
    // Mark exactly what was sent as confirmed; anything changed meanwhile goes next time.
    upserts.forEach((u) => shadow.set(keyOf(u.collection, u.id), { ref: u.data, json: u.json }));
    deletes.forEach((d) => shadow.delete(keyOf(d.collection, d.id)));
    clearTimeout(retryTimer);
    const left = diff();
    writeOutbox([...left.upserts.map((u) => keyOf(u.collection, u.id)), ...left.deletes.map((d) => keyOf(d.collection, d.id))], readOutbox().settings);
    if (left.upserts.length || left.deletes.length) schedulePush(50);
    else status(navigator.onLine ? "synced" : "offline");
  } catch (err) {
    console.warn("[sync] push failed; will retry", err);
    status(navigator.onLine ? "error" : "offline");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => schedulePush(0), RETRY_DELAY);
  } finally {
    pushing = false;
  }
}

function scheduleSettingsPush() {
  writeOutbox(readOutbox().keys, true);
  clearTimeout(settingsTimer);
  settingsTimer = setTimeout(pushSettings, SETTINGS_DELAY);
}

async function pushSettings() {
  settingsTimer = null;
  if (!started) return;
  const target = fid;
  const settings = familySettingsPayload();
  try {
    status("syncing");
    await backend.families.updateSettings(target, { name: settings.familyName, settings });
    if (target !== fid) return;
    writeOutbox(readOutbox().keys, false);
    if (session.family && settings.familyName) setSession({ family: { ...session.family, name: settings.familyName } });
    status("synced");
  } catch (err) {
    console.warn("[sync] settings push failed; will retry", err);
    status(navigator.onLine ? "error" : "offline");
    clearTimeout(settingsTimer);
    settingsTimer = setTimeout(pushSettings, RETRY_DELAY);
  }
}

/* ------------------------------------------------------------ Receiving --- */

function onRemoteRecord({ collection, id, data, deleted }) {
  if (!store.COLLECTIONS.includes(collection)) return;
  const key = keyOf(collection, id);
  const local = store.find(collection, id);
  const known = shadow.get(key);
  const pendingHere = local ? known?.ref !== local && known?.json !== JSON.stringify(local) : Boolean(known);

  if (deleted) {
    shadow.delete(key);
    if (local) store.applyRemote(collection, id, null);
    return;
  }
  const incoming = store.normalized(collection, { ...data, id });
  if (!incoming) return;
  const json = JSON.stringify(incoming);
  // Our own save echoing back, or an older save arriving after a newer local edit.
  if (local && JSON.stringify(local) === json) {
    shadow.set(key, { ref: local, json });
    return;
  }
  if (pendingHere && local && Number(local.updatedAt) > Number(incoming.updatedAt)) return;
  store.applyRemote(collection, id, incoming);
  const applied = store.find(collection, id);
  if (applied) shadow.set(key, { ref: applied, json: JSON.stringify(applied) });
}

function onRemoteFamily({ name, settings }) {
  if (settingsTimer) return; // our own unsent change wins until it's sent
  store.applyRemoteSettings({ ...settings, familyName: name || settings?.familyName });
  if (session.family && name) setSession({ family: { ...session.family, name } });
}

/* ------------------------------------------------------------ Lifecycle --- */

/**
 * Open a family: show the cached copy at once (already loaded by the store),
 * then fetch the cloud copy, merge any unsent local changes, and go live.
 */
export async function start({ backend: b, familyId, onMembersChange, onAccessLost }) {
  stop();
  backend = b;
  fid = familyId;
  started = true;
  status("syncing");

  unsubscribeRemote = backend.data.subscribe(fid, {
    onRecord: (r) => started && onRemoteRecord(r),
    onFamily: (f) => started && onRemoteFamily(f),
    onMembers: (m) => {
      if (!started) return;
      if (m.type === "DELETE" && (m.userId === session.user?.id || m.userId === "*")) onAccessLost?.();
      else onMembersChange?.(m);
    },
    onStatus: (s) => {
      if (!started) return;
      if (s === "live" && session.sync !== "syncing") {
        status("synced");
        schedulePush(0);
      } else if (s === "offline") status("offline");
    },
  });

  await refresh();

  unsubscribeStore = store.subscribe((event) => {
    if (!started || event.remote || event.type === "error") return;
    if (event.type === "settings" || event.type === "replace" || event.type === "batch") {
      const keys = event.type === "settings" ? Object.keys(event.patch ?? {}) : store.FAMILY_SETTING_KEYS;
      if (keys.some((k) => store.FAMILY_SETTING_KEYS.includes(k))) scheduleSettingsPush();
      if (event.type === "settings") return;
    }
    schedulePush();
  });

  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
}

/** Load the cloud copy and merge local changes that never reached it. */
/** JSON of every record, to spot what changes here while the cloud copy is loading. */
function snapshot() {
  const out = new Map();
  const state = store.getState();
  for (const c of store.COLLECTIONS) for (const r of state[c]) out.set(keyOf(c, r.id), JSON.stringify(r));
  return out;
}

export async function refresh() {
  const target = fid;
  status("syncing");
  const before = snapshot();
  const settingsBefore = JSON.stringify(store.pickFamilySettings(store.getSettings()));
  let remote;
  try {
    remote = await backend.data.load(target);
  } catch (err) {
    if (target !== fid) return;
    console.warn("[sync] couldn't load the family", err);
    status(navigator.onLine ? "error" : "offline");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => refresh(), RETRY_DELAY);
    throw err;
  }
  if (target !== fid) return;

  const outbox = readOutbox();
  const pendingKeys = new Set(outbox.keys);
  const local = store.getState();
  // Anything added, edited or deleted here while the cloud copy was loading counts as unsent.
  const after = snapshot();
  for (const [key, json] of after) if (before.get(key) !== json) pendingKeys.add(key);
  for (const key of before.keys()) if (!after.has(key)) pendingKeys.add(key);
  if (JSON.stringify(store.pickFamilySettings(local.settings)) !== settingsBefore) outbox.settings = true;
  const byCollection = Object.fromEntries(store.COLLECTIONS.map((c) => [c, []]));
  shadow.clear();
  const serverKeys = new Set();
  for (const row of remote.records) {
    if (!byCollection[row.collection]) continue;
    const record = store.normalized(row.collection, { ...row.data, id: row.id });
    if (!record) continue;
    serverKeys.add(keyOf(row.collection, row.id));
    shadow.set(keyOf(row.collection, row.id), { ref: null, json: JSON.stringify(record) });
    const key = keyOf(row.collection, row.id);
    if (!pendingKeys.has(key)) byCollection[row.collection].push(record);
  }
  // Unsent local edits and additions win; unsent local deletions stay deleted.
  for (const key of pendingKeys) {
    const slash = key.indexOf("/");
    const c = key.slice(0, slash);
    const id = key.slice(slash + 1);
    const mine = local[c]?.find((r) => r.id === id);
    if (mine) byCollection[c]?.push(mine);
  }
  const familySettings = outbox.settings ? store.pickFamilySettings(local.settings) : { ...remote.settings, familyName: remote.name };
  store.hydrate({ records: byCollection, familySettings });

  // Point the shadow at the objects now in the store, so unchanged ones aren't re-sent.
  for (const c of store.COLLECTIONS) {
    for (const record of store.all(c)) {
      const known = shadow.get(keyOf(c, record.id));
      if (known && known.json === JSON.stringify(record)) known.ref = record;
    }
  }
  status("synced");
  if (outbox.settings) scheduleSettingsPush();
  schedulePush(0);
}

function onOnline() {
  status("syncing");
  refresh().catch(() => {});
}
function onOffline() {
  status("offline");
}

export function stop() {
  started = false;
  clearTimeout(pushTimer);
  clearTimeout(settingsTimer);
  clearTimeout(retryTimer);
  pushTimer = settingsTimer = retryTimer = null;
  unsubscribeStore?.();
  unsubscribeRemote?.();
  unsubscribeStore = unsubscribeRemote = null;
  window.removeEventListener("online", onOnline);
  window.removeEventListener("offline", onOffline);
  shadow.clear();
}

/** Send everything now (e.g. before signing out). Resolves when nothing is left or it fails. */
export async function flush() {
  if (!started) return true;
  clearTimeout(pushTimer);
  await push();
  if (settingsTimer) {
    clearTimeout(settingsTimer);
    await pushSettings();
  }
  const left = diff();
  return !left.upserts.length && !left.deletes.length && !readOutbox().settings;
}

/** Number of changes saved here that the cloud hasn't confirmed yet. */
export function pendingCount() {
  if (!started) return 0;
  const { upserts, deletes } = diff();
  return upserts.length + deletes.length + (readOutbox().settings ? 1 : 0);
}
