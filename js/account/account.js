/**
 * Kinnest: account flow.
 *
 * resolveStart() runs before the app shell is drawn and decides how Kinnest
 * opens: in local mode (no accounts configured), in demo mode, or signed in
 * to a family. It shows the sign-in and family screens as needed and only
 * resolves once there's something to open.
 *
 * The rest of the file holds the in-app account actions (sign out, switch
 * family, invite, leave…) used by the top bar and Settings.
 */

import * as store from "../core/store.js";
import * as sync from "../core/sync.js";
import { loadBackend, session, setSession, appUrl, isCloud } from "../core/backend.js";
import { forgetCachedFiles } from "../core/files.js";
import * as screens from "./auth-screens.js";

const MODE_KEY = "kinnest.mode";            // "demo" when the visitor chose to explore without an account
const INVITE_KEY = "kinnest.pendingInvite"; // invite code from a link, kept through sign-up
const lastFamilyKey = (uid) => `kinnest.lastFamily.${uid}`;
export const cacheKey = (uid, fid) => `kinnest.cloud.${uid}.${fid}`;

const safe = {
  get: (k, s = localStorage) => { try { return s.getItem(k); } catch { return null; } },
  set: (k, v, s = localStorage) => { try { s.setItem(k, v); } catch { /* ignore */ } },
  del: (k, s = localStorage) => { try { s.removeItem(k); } catch { /* ignore */ } },
};

/** Take ?invite=CODE out of the address bar and remember it for after sign-in. */
function captureInvite() {
  const params = new URLSearchParams(location.search);
  const code = params.get("invite");
  if (!code) return;
  safe.set(INVITE_KEY, code.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 20), sessionStorage);
  safe.del(MODE_KEY); // an invite means they want the real thing, not the demo
  params.delete("invite");
  const query = params.toString();
  history.replaceState(null, "", `${location.pathname}${query ? `?${query}` : ""}${location.hash}`);
}
const pendingInvite = () => safe.get(INVITE_KEY, sessionStorage);
const clearInvite = () => safe.del(INVITE_KEY, sessionStorage);

/** What could be brought into a new family from this browser (not the demo family). */
function localDataSummary() {
  const saved = store.peekSaved();
  if (!saved || saved.meta?.demo) return null;
  const records = store.COLLECTIONS.filter((c) => c !== "activity").reduce((t, c) => t + saved[c].length, 0);
  return records ? { records, familyName: saved.settings.familyName, state: saved } : null;
}

/* ============================================================ Start-up === */

/**
 * @returns {Promise<{mode:"local"|"demo"|"cloud", key?:string, notice?:string}>}
 */
export async function resolveStart() {
  let backend;
  try {
    backend = await loadBackend();
  } catch (err) {
    console.error("[account] backend failed to load", err);
    return new Promise((resolve) => {
      screens.showProblem({
        title: "Can't reach Kinnest",
        message: err.message || "Check your internet connection and try again.",
        onRetry: () => location.reload(),
        onDemo: () => { safe.set(MODE_KEY, "demo"); screens.closeAuth(); resolve({ mode: "demo" }); },
      });
    });
  }
  if (!backend) return { mode: "local" };
  setSession({ backend });
  captureInvite();

  let init;
  try {
    init = await backend.auth.init();
  } catch (err) {
    console.error("[account] auth init failed", err);
    init = { user: null, recovery: false, linkError: null };
  }

  return new Promise((resolve) => {
    const done = (result) => {
      screens.closeAuth();
      resolve(result);
    };
    const flow = createFlow(backend, done);
    const flags = consumeStartFlags();
    if (init.recovery && init.user) flow.newPassword(init.user);
    else if (init.user && flags.addFamily) flow.addFamily(init.user);
    else if (init.user) flow.signedIn(init.user);
    else if (safe.get(MODE_KEY) === "demo" && !pendingInvite() && !init.linkError) done({ mode: "demo" });
    else flow.welcome({ tab: flags.tab || undefined, message: init.linkError ? `${init.linkError} Please try again.` : "", messageTone: "danger" });
  });
}

function createFlow(backend, done) {
  const redirect = () => appUrl();

  const flow = {
    welcome(opts = {}) {
      screens.showWelcome({
        tab: opts.tab ?? (pendingInvite() ? "signup" : "signin"),
        email: opts.email ?? "",
        message: opts.message ?? "",
        messageTone: opts.messageTone ?? "info",
        invite: Boolean(pendingInvite()),
        onSignIn: async ({ email, password }) => {
          const user = await backend.auth.signIn({ email, password });
          safe.del(MODE_KEY);
          await flow.signedIn(user);
        },
        onSignUp: async ({ name, email, password }) => {
          const res = await backend.auth.signUp({ name, email, password, redirectTo: redirect() });
          safe.del(MODE_KEY);
          if (res.needsConfirmation) flow.checkEmail(email, "confirm", () => backend.auth.resendConfirmation(email, redirect()));
          else await flow.signedIn(res.user);
        },
        onForgot: (email) => flow.forgot(email),
        onDemo: () => {
          clearInvite();
          safe.set(MODE_KEY, "demo");
          done({ mode: "demo" });
        },
      });
    },

    forgot(email) {
      screens.showForgot({
        email,
        onBack: (e) => flow.welcome({ email: e }),
        onSend: async (e) => {
          await backend.auth.requestPasswordReset(e, redirect());
          flow.checkEmail(e, "reset", () => backend.auth.requestPasswordReset(e, redirect()));
        },
      });
    },

    checkEmail(email, reason, resend) {
      screens.showCheckEmail({ email, reason, onBack: () => flow.welcome({ email }), onResend: resend });
    },

    newPassword(user) {
      screens.showNewPassword({
        email: user.email,
        onSave: async (password) => {
          await backend.auth.updatePassword(password);
          await flow.signedIn(user, { notice: "Your password was changed." });
        },
        onCancel: () => flow.signedIn(user),
      });
    },

    async signedIn(user, { notice = "" } = {}) {
      setSession({ user });
      screens.showLoading();
      let families;
      try {
        families = await backend.families.mine();
      } catch (err) {
        screens.showProblem({ title: "Couldn't open your family", message: err.message, onRetry: () => location.reload() });
        return;
      }

      const code = pendingInvite();
      if (code) {
        let invite = null;
        try { invite = await backend.families.previewInvite(code); } catch { invite = null; }
        if (invite) return flow.setup(user, families, { ...invite, code });
        clearInvite();
        if (!families.length) return flow.setup(user, families, null, "That invite link isn't valid any more. Ask for a new one, or start your own family.");
      }

      if (!families.length) return flow.setup(user, families);
      const last = safe.get(lastFamilyKey(user.id));
      const family = families.find((f) => f.id === last) ?? families[0];
      flow.open(user, family, { notice });
    },

    async addFamily(user) {
      setSession({ user });
      screens.showLoading("Loading your families…");
      try {
        flow.setup(user, await backend.families.mine());
      } catch (err) {
        screens.showProblem({ title: "Couldn't load your families", message: err.message, onRetry: () => location.reload() });
      }
    },

    setup(user, families, invite = null, message = "") {
      screens.showFamilySetup({
        user,
        families,
        invite,
        message,
        localData: families.length ? null : localDataSummary(),
        onBack: families.length ? () => flow.open(user, families[0]) : null,
        onSignOut: () => signOut({ skipFlush: true }),
        onCreate: async ({ name, bring }) => {
          const local = bring ? localDataSummary() : null;
          const settings = store.pickFamilySettings({ ...(local?.state.settings ?? {}), familyName: name });
          const fid = await backend.families.create({ name, settings, myName: user.name || "" });
          if (local) {
            const upserts = [];
            for (const c of store.COLLECTIONS) for (const r of local.state[c]) upserts.push({ collection: c, id: r.id, data: r });
            await backend.data.push(fid, upserts, []);
            const me = local.state.settings.profile.memberId;
            if (me) await backend.families.linkMember(fid, me, user.name || null);
          }
          flow.open(user, { id: fid, name, role: "owner", memberId: local?.state.settings.profile.memberId ?? "" }, { created: !local });
        },
        onJoin: async (inviteCode) => {
          const fid = await backend.families.join(inviteCode, user.name || "");
          clearInvite();
          const mine = await backend.families.mine();
          const family = mine.find((f) => f.id === fid) ?? { id: fid, name: invite?.familyName ?? "Family", role: "member", memberId: "" };
          flow.open(user, family, { joined: true });
        },
      });
    },

    open(user, family, extras = {}) {
      safe.set(lastFamilyKey(user.id), family.id);
      setSession({ mode: "cloud", user, family });
      done({ mode: "cloud", key: cacheKey(user.id, family.id), ...extras });
    },
  };
  return flow;
}

/* ============================================================ In the app === */

/** Copy the account's details into this device's profile settings. */
export function applyProfileFromSession() {
  if (!isCloud()) return;
  const s = store.getSettings();
  const linked = session.family.memberId && store.find("members", session.family.memberId) ? session.family.memberId : s.profile.memberId;
  const patch = {
    name: session.user.name || s.profile.name || session.user.email.split("@")[0],
    email: session.user.email,
    memberId: linked || "",
  };
  if (patch.name !== s.profile.name || patch.email !== s.profile.email || patch.memberId !== s.profile.memberId) {
    store.updateSettings({ profile: patch });
  }
}

/** Refresh the list of people with logins in this family. */
export async function loadMembers() {
  if (!isCloud()) return [];
  const members = await session.backend.families.members(session.family.id);
  const mine = members.find((m) => m.userId === session.user.id);
  setSession({ members, family: mine ? { ...session.family, role: mine.role, memberId: mine.memberId } : session.family });
  return members;
}

/** Which family member profile is me (and my display name), saved to the account. */
export async function linkMyProfile(memberId, name) {
  store.updateSettings({ profile: { memberId: memberId || "", ...(name ? { name } : {}) } });
  if (!isCloud()) return;
  if (name && name !== session.user.name) {
    const user = await session.backend.auth.updateProfile({ name });
    setSession({ user: { ...session.user, ...user } });
  }
  await session.backend.families.linkMember(session.family.id, memberId || "", name || null);
  setSession({ family: { ...session.family, memberId: memberId || "" } });
}

/**
 * Sign out of this device. Unsent changes are sent first when possible.
 * @returns {Promise<boolean>} false if it was cancelled because changes couldn't be sent
 */
export async function signOut({ skipFlush = false, force = false, keepCache = false } = {}) {
  if (!skipFlush && isCloud()) {
    const ok = await sync.flush().catch(() => false);
    if (!ok && !force) return false;
  }
  sync.stop();
  if (isCloud() && !keepCache) {
    // This device's copy of the family is removed on sign-out, so the next person can't read it.
    safe.del(cacheKey(session.user.id, session.family.id));
    safe.del(`kinnest.outbox.${session.user.id}.${session.family.id}`);
    await forgetCachedFiles(session.family.id);
  }
  safe.del(MODE_KEY);
  try { await session.backend?.auth.signOut(); } catch { /* signed out locally regardless */ }
  location.replace(`${location.pathname}#/dashboard`);
  location.reload();
  return true;
}

/** Leave demo mode for the sign-in screen. */
export function leaveDemo(tab = "signin") {
  safe.del(MODE_KEY);
  safe.set("kinnest.startTab", tab, sessionStorage);
  location.replace(`${location.pathname}#/dashboard`);
  location.reload();
}

/** Open another family (or the "add a family" screen with id "new"). */
export async function switchFamily(id) {
  await sync.flush().catch(() => false);
  if (id === "new") safe.set("kinnest.addFamily", "1", sessionStorage);
  else safe.set(lastFamilyKey(session.user.id), id);
  location.replace(`${location.pathname}#/dashboard`);
  location.reload();
}

/** After leaving or losing access to a family: forget it here and reopen. */
export async function forgetFamily(fid) {
  sync.stop();
  safe.del(cacheKey(session.user.id, fid));
  safe.del(`kinnest.outbox.${session.user.id}.${fid}`);
  safe.del(lastFamilyKey(session.user.id));
  await forgetCachedFiles(fid);
  location.replace(`${location.pathname}#/dashboard`);
  location.reload();
}

export async function listMyFamilies() {
  return isCloud() ? session.backend.families.mine() : [];
}

export const consumeStartFlags = () => {
  const tab = safe.get("kinnest.startTab", sessionStorage);
  const add = safe.get("kinnest.addFamily", sessionStorage);
  safe.del("kinnest.startTab", sessionStorage);
  safe.del("kinnest.addFamily", sessionStorage);
  return { tab, addFamily: Boolean(add) };
};
