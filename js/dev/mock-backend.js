/**
 * Kinnest: a pretend server for development (localhost only).
 *
 * Lets you try sign-up, families, invites and live sync without a Supabase
 * project. "Server" data is kept in this browser's localStorage under
 * kinnest.mock.*, and changes reach other tabs through a BroadcastChannel,
 * so two tabs with two different people signed in behave like two devices.
 *
 * It follows the same rules as supabase/schema.sql (who can read, invite,
 * change roles…) so the app can be tested against them. It is NOT secure and
 * is never loaded unless you open Kinnest on localhost with ?mock-backend=on.
 */

const DB_KEY = "kinnest.mock.db";
const SESSION_KEY = "kinnest.mock.session"; // per tab, so each tab can be a different person
const CHANNEL = "kinnest-mock";
const FILES_DB = "kinnest-mock-files";
const LATENCY = 120;

const wait = (ms = LATENCY) => new Promise((r) => setTimeout(r, ms));
const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();
const fail = (message) => { throw new Error(message); };
const clone = (v) => JSON.parse(JSON.stringify(v));

function readDB() {
  try {
    return { users: [], families: [], members: [], invites: [], records: [], ...JSON.parse(localStorage.getItem(DB_KEY) || "{}") };
  } catch {
    return { users: [], families: [], members: [], invites: [], records: [] };
  }
}
const writeDB = (db) => localStorage.setItem(DB_KEY, JSON.stringify(db));

async function hash(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`kinnest-mock:${text}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* Files live in their own IndexedDB so they behave like a remote bucket. */
function filesDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(FILES_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("objects");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function filesTx(mode, fn) {
  const db = await filesDB();
  return new Promise((resolve, reject) => {
    const t = db.transaction("objects", mode);
    const req = fn(t.objectStore("objects"));
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}

export function createMockBackend() {
  const channel = new BroadcastChannel(CHANNEL);
  const subscribers = new Set();
  const authListeners = new Set();

  const session = () => {
    try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null"); } catch { return null; }
  };
  const me = () => session()?.userId ?? fail("Your session has expired. Please sign in again.");
  const userOf = (db, uid) => db.users.find((u) => u.id === uid);
  const toUser = (u) => (u ? { id: u.id, email: u.email, name: u.name } : null);
  const membership = (db, fid, uid = me()) => db.members.find((m) => m.familyId === fid && m.userId === uid);
  const requireMember = (db, fid) => membership(db, fid) ?? fail("You don't have permission to do that in this family.");
  const requireAdmin = (db, fid) => {
    const m = membership(db, fid);
    if (!m || !["owner", "admin"].includes(m.role)) fail("Only family admins can do that.");
    return m;
  };

  /** Deliver a change to this tab's listeners and to every other tab. */
  function broadcast(message) {
    channel.postMessage(message);
    deliver(message);
  }
  function deliver(message) {
    // Like Realtime + RLS: only deliver to people who can see the family.
    const uid = session()?.userId;
    const db = readDB();
    subscribers.forEach((s) => {
      if (s.fid !== message.familyId) return;
      if (message.type === "members") return s.onMembers?.({ type: message.event, userId: message.userId });
      if (!uid || !membership(db, s.fid, uid)) return;
      if (message.type === "record") s.onRecord?.(message.record);
      if (message.type === "family") s.onFamily?.(message.family);
    });
  }
  channel.onmessage = (e) => deliver(e.data);

  const startSession = (user) => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ userId: user.id }));
    authListeners.forEach((fn) => fn("SIGNED_IN", toUser(user)));
  };

  const auth = {
    async init() {
      await wait(60);
      const params = new URLSearchParams(location.search);
      const resetFor = params.get("mock-recovery");
      if (resetFor) {
        history.replaceState(null, "", `${location.pathname}#/dashboard`);
        const db = readDB();
        const user = db.users.find((u) => u.email === resetFor);
        if (user) {
          startSession(user);
          return { user: toUser(user), recovery: true, linkError: null };
        }
        return { user: null, recovery: false, linkError: "This password reset link is invalid or has expired." };
      }
      const s = session();
      const user = s && userOf(readDB(), s.userId);
      if (s && !user) sessionStorage.removeItem(SESSION_KEY);
      return { user: toUser(user), recovery: false, linkError: null };
    },
    async signUp({ name, email, password }) {
      await wait();
      const db = readDB();
      email = email.trim().toLowerCase();
      if (db.users.some((u) => u.email === email)) fail("There's already an account with this email. Sign in instead.");
      if (password.length < 8) fail("Choose a stronger password: at least 8 characters, mixing letters and numbers.");
      const user = { id: id(), email, name: name.trim(), password: await hash(password), createdAt: now() };
      db.users.push(user);
      writeDB(db);
      startSession(user);
      return { user: toUser(user), needsConfirmation: false };
    },
    async resendConfirmation() {
      await wait(); // the mock confirms addresses straight away
    },
    async signIn({ email, password }) {
      await wait();
      const db = readDB();
      const user = db.users.find((u) => u.email === email.trim().toLowerCase());
      if (!user || user.password !== (await hash(password))) fail("That email and password don't match. Check them and try again.");
      startSession(user);
      return toUser(user);
    },
    async signOut() {
      sessionStorage.removeItem(SESSION_KEY);
      authListeners.forEach((fn) => fn("SIGNED_OUT", null));
    },
    async requestPasswordReset(email, redirectTo) {
      await wait();
      // A real server emails this link. Here it's printed so you can open it.
      const link = `${redirectTo.split("#")[0].split("?")[0]}?mock-recovery=${encodeURIComponent(email.trim().toLowerCase())}`;
      console.info(`[mock backend] Password reset link for ${email}: ${link}`);
      window.__kinnestMockResetLink = link;
    },
    async updatePassword(password) {
      await wait();
      if (password.length < 8) fail("Choose a stronger password: at least 8 characters, mixing letters and numbers.");
      const db = readDB();
      const user = userOf(db, me());
      const next = await hash(password);
      if (user.password === next) fail("Your new password must be different from the old one.");
      user.password = next;
      writeDB(db);
    },
    async updateProfile({ name }) {
      const db = readDB();
      const user = userOf(db, me());
      user.name = name;
      writeDB(db);
      return toUser(user);
    },
    async deleteAccount() {
      await wait();
      const db = readDB();
      const uid = me();
      for (const m of db.members.filter((x) => x.userId === uid && x.role === "owner")) {
        const heir = db.members
          .filter((x) => x.familyId === m.familyId && x.userId !== uid)
          .sort((a, b) => (b.role === "admin") - (a.role === "admin") || a.joinedAt.localeCompare(b.joinedAt))[0];
        if (heir) heir.role = "owner";
        else dropFamily(db, m.familyId);
      }
      db.members = db.members.filter((x) => x.userId !== uid);
      db.users = db.users.filter((u) => u.id !== uid);
      writeDB(db);
      sessionStorage.removeItem(SESSION_KEY);
    },
    onChange(fn) {
      authListeners.add(fn);
      return () => authListeners.delete(fn);
    },
  };

  function dropFamily(db, fid) {
    db.families = db.families.filter((f) => f.id !== fid);
    db.members = db.members.filter((m) => m.familyId !== fid);
    db.invites = db.invites.filter((i) => i.familyId !== fid);
    db.records = db.records.filter((r) => r.familyId !== fid);
  }

  const families = {
    async mine() {
      await wait(60);
      const db = readDB();
      const uid = me();
      return db.members
        .filter((m) => m.userId === uid)
        .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
        .map((m) => ({ id: m.familyId, name: db.families.find((f) => f.id === m.familyId)?.name ?? "Family", role: m.role, memberId: m.memberId }));
    },
    async create({ name, settings = {}, myName = "", myMemberId = "" }) {
      await wait();
      const db = readDB();
      const uid = me();
      if (!name?.trim()) fail("Give your family a name.");
      if (db.members.filter((m) => m.userId === uid).length >= 5) fail("You can belong to at most 5 families.");
      const fid = id();
      db.families.push({ id: fid, name: name.trim().slice(0, 80), settings, createdBy: uid, createdAt: now() });
      db.members.push({ familyId: fid, userId: uid, role: "owner", memberId: myMemberId, name: myName, email: userOf(db, uid).email, joinedAt: now() });
      writeDB(db);
      return fid;
    },
    async previewInvite(code) {
      await wait(60);
      const db = readDB();
      me();
      const inv = db.invites.find((i) => i.code === code.trim().toUpperCase());
      if (!inv) return null;
      return { familyName: db.families.find((f) => f.id === inv.familyId)?.name ?? "Family", role: inv.role, expired: inv.expiresAt <= now() || inv.uses >= inv.maxUses };
    },
    async join(code, myName = "") {
      await wait();
      const db = readDB();
      const uid = me();
      const inv = db.invites.find((i) => i.code === code.trim().toUpperCase()) ?? fail("That invite code doesn't exist. Check it and try again.");
      if (membership(db, inv.familyId, uid)) return inv.familyId;
      if (inv.expiresAt <= now() || inv.uses >= inv.maxUses) fail("This invite has expired. Ask for a new one.");
      if (db.members.filter((m) => m.userId === uid).length >= 5) fail("You can belong to at most 5 families.");
      db.members.push({ familyId: inv.familyId, userId: uid, role: inv.role, memberId: "", name: myName, email: userOf(db, uid).email, joinedAt: now() });
      inv.uses += 1;
      writeDB(db);
      broadcast({ type: "members", familyId: inv.familyId, event: "INSERT", userId: uid });
      return inv.familyId;
    },
    async members(fid) {
      await wait(60);
      const db = readDB();
      requireMember(db, fid);
      return db.members
        .filter((m) => m.familyId === fid)
        .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
        .map((m) => ({ userId: m.userId, name: m.name, email: m.email, role: m.role, memberId: m.memberId, joinedAt: m.joinedAt }));
    },
    async linkMember(fid, memberId, myName = null) {
      const db = readDB();
      const m = requireMember(db, fid);
      m.memberId = memberId ?? "";
      if (myName != null) m.name = myName;
      writeDB(db);
      broadcast({ type: "members", familyId: fid, event: "UPDATE", userId: m.userId });
    },
    async setRole(fid, userId, role) {
      await wait();
      const db = readDB();
      requireAdmin(db, fid);
      if (!["admin", "member"].includes(role)) fail("Unknown role.");
      if (userId === me()) fail("You can't change your own role.");
      const m = membership(db, fid, userId);
      if (!m || m.role === "owner") fail("That person isn't in this family, or is its owner.");
      m.role = role;
      writeDB(db);
      broadcast({ type: "members", familyId: fid, event: "UPDATE", userId });
    },
    async remove(fid, userId) {
      await wait();
      const db = readDB();
      requireAdmin(db, fid);
      if (userId === me()) fail('Use "Leave family" to remove yourself.');
      const m = membership(db, fid, userId);
      if (!m || m.role === "owner") fail("That person isn't in this family, or is its owner.");
      db.members = db.members.filter((x) => x !== m);
      writeDB(db);
      broadcast({ type: "members", familyId: fid, event: "DELETE", userId });
    },
    async leave(fid) {
      await wait();
      const db = readDB();
      const m = requireMember(db, fid);
      if (m.role === "owner") fail("You own this family. Delete it, or ask for ownership to be handed over first.");
      db.members = db.members.filter((x) => x !== m);
      writeDB(db);
      broadcast({ type: "members", familyId: fid, event: "DELETE", userId: m.userId });
    },
    async destroy(fid) {
      await wait();
      const db = readDB();
      if (membership(db, fid)?.role !== "owner") fail("Only the family's owner can delete it.");
      const userIds = db.members.filter((m) => m.familyId === fid).map((m) => m.userId);
      try { await files.removeAll(fid); } catch { /* ignore */ }
      dropFamily(db, fid);
      writeDB(db);
      userIds.forEach((userId) => broadcast({ type: "members", familyId: fid, event: "DELETE", userId }));
    },
    async createInvite(fid, role = "member") {
      await wait();
      const db = readDB();
      requireAdmin(db, fid);
      if (!["admin", "member"].includes(role)) fail("Unknown role.");
      const inv = { code: id().replace(/-/g, "").slice(0, 10).toUpperCase(), familyId: fid, role, createdAt: now(), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), uses: 0, maxUses: 20 };
      db.invites.push(inv);
      writeDB(db);
      return { code: inv.code, role, expiresAt: inv.expiresAt, uses: 0, maxUses: 20 };
    },
    async invites(fid) {
      await wait(60);
      const db = readDB();
      requireAdmin(db, fid);
      return db.invites
        .filter((i) => i.familyId === fid && i.expiresAt > now())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((i) => ({ code: i.code, role: i.role, expiresAt: i.expiresAt, uses: i.uses, maxUses: i.maxUses }));
    },
    async revokeInvite(code) {
      await wait();
      const db = readDB();
      const inv = db.invites.find((i) => i.code === code);
      if (inv) requireAdmin(db, inv.familyId);
      db.invites = db.invites.filter((i) => i.code !== code);
      writeDB(db);
    },
    async updateSettings(fid, { name, settings }) {
      await wait();
      const db = readDB();
      requireMember(db, fid);
      const fam = db.families.find((f) => f.id === fid);
      if (typeof name === "string" && name.trim()) fam.name = name.trim().slice(0, 80);
      if (settings) fam.settings = settings;
      writeDB(db);
      broadcast({ type: "family", familyId: fid, family: { name: fam.name, settings: fam.settings } });
    },
  };

  const data = {
    async load(fid) {
      await wait();
      const db = readDB();
      requireMember(db, fid);
      const fam = db.families.find((f) => f.id === fid);
      return {
        name: fam.name,
        settings: clone(fam.settings ?? {}),
        records: db.records.filter((r) => r.familyId === fid && !r.deleted).map((r) => ({ collection: r.collection, id: r.id, data: clone(r.data) })),
      };
    },
    async push(fid, upserts = [], deletes = []) {
      await wait();
      if (!navigator.onLine) fail("Can't reach Kinnest's server. Check your internet connection and try again.");
      const db = readDB();
      requireMember(db, fid);
      const out = [];
      const put = (collection, rid, payload, deleted) => {
        let row = db.records.find((r) => r.familyId === fid && r.collection === collection && r.id === rid);
        if (!row) db.records.push((row = { familyId: fid, collection, id: rid }));
        Object.assign(row, { data: clone(payload), deleted, updatedAt: now(), updatedBy: me() });
        out.push({ collection, id: rid, data: row.data, deleted });
      };
      upserts.forEach((u) => put(u.collection, u.id, u.data, false));
      deletes.forEach((d) => put(d.collection, d.id, {}, true));
      writeDB(db);
      out.forEach((record) => broadcast({ type: "record", familyId: fid, record }));
    },
    subscribe(fid, handlers) {
      const sub = { fid, ...handlers };
      subscribers.add(sub);
      setTimeout(() => handlers.onStatus?.("live"), 30);
      const onOnline = () => handlers.onStatus?.(navigator.onLine ? "live" : "offline");
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOnline);
      return () => {
        subscribers.delete(sub);
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOnline);
      };
    },
  };

  const files = {
    async upload(fid, docId, blob) {
      await wait();
      requireMember(readDB(), fid);
      if (blob.size > 10 * 1024 * 1024) fail("That file is too large. Files must be 10 MB or smaller.");
      await filesTx("readwrite", (s) => s.put(blob, `${fid}/${docId}`));
    },
    async download(fid, docId) {
      await wait();
      requireMember(readDB(), fid);
      const blob = await filesTx("readonly", (s) => s.get(`${fid}/${docId}`));
      return blob ?? fail("Couldn't open the file.");
    },
    async remove(fid, docIds) {
      requireMember(readDB(), fid);
      await filesTx("readwrite", (s) => docIds.forEach((d) => s.delete(`${fid}/${d}`)));
    },
    async removeAll(fid) {
      const keys = (await filesTx("readonly", (s) => s.getAllKeys())) ?? [];
      await filesTx("readwrite", (s) => keys.filter((k) => String(k).startsWith(`${fid}/`)).forEach((k) => s.delete(k)));
    },
  };

  console.info("[kinnest] Using the development mock backend. Data stays in this browser. Turn off with ?mock-backend=off");
  return { kind: "mock", auth, families, data, files };
}
