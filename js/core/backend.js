/**
 * Kinnest: which backend to use, and the shared account state.
 *
 * Three ways Kinnest can run:
 *   - "local": no accounts configured (js/config/backend.js empty). Data is
 *     saved in this browser only. This is how Kinnest always worked.
 *   - "demo": accounts are configured, but the visitor chose "Explore the
 *     demo" instead of signing in. Same as local, with sign-up prompts.
 *   - "cloud": signed in to a family. Data syncs through the backend.
 *
 * Every backend implements the same interface (see backend-supabase.js and
 * js/dev/mock-backend.js), so the rest of the app never talks to Supabase
 * directly:
 *
 *   auth:     init, signUp, resendConfirmation, signIn, signOut, requestPasswordReset,
 *             updatePassword, updateProfile, deleteAccount, onChange
 *   families: mine, create, previewInvite, join, members, linkMember,
 *             setRole, remove, leave, destroy, createInvite, invites,
 *             revokeInvite, updateSettings
 *   data:     load, push, subscribe
 *   files:    upload, download, remove, removeAll
 */

import { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_JS_URL } from "../config/backend.js";

const MOCK_FLAG = "kinnest.dev.mockBackend";
const isLocalHost = () => ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) || location.hostname.endsWith(".localhost");

/**
 * The developer mock backend (simulated server inside the browser) is only
 * available on localhost, so contributors can try accounts without Supabase.
 * Turn it on with ?mock-backend=on and off with ?mock-backend=off.
 */
function mockRequested() {
  if (!isLocalHost()) return false;
  const flag = new URLSearchParams(location.search).get("mock-backend");
  try {
    if (flag === "on") localStorage.setItem(MOCK_FLAG, "1");
    if (flag === "off") localStorage.removeItem(MOCK_FLAG);
    return localStorage.getItem(MOCK_FLAG) === "1";
  } catch {
    return false;
  }
}

export const accountsConfigured = () => Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

/** Create the backend, or return null when accounts are off. */
export async function loadBackend() {
  if (mockRequested()) {
    const { createMockBackend } = await import("../dev/mock-backend.js");
    return createMockBackend();
  }
  if (!accountsConfigured()) return null;
  const { createSupabaseBackend } = await import("./backend-supabase.js");
  return createSupabaseBackend({ url: SUPABASE_URL, key: SUPABASE_ANON_KEY, scriptUrl: SUPABASE_JS_URL });
}

/* ------------------------------------------------------------ Session --- */

/** Shared account state. Read it anywhere; change it only through setSession(). */
export const session = {
  mode: "local",      // local | demo | cloud
  backend: null,
  user: null,         // { id, email, name }
  family: null,       // { id, name, role, memberId }
  members: [],        // people with logins in this family
  sync: "idle",       // idle | syncing | synced | offline | error
};

const listeners = new Set();

export function setSession(patch) {
  Object.assign(session, patch);
  listeners.forEach((fn) => { try { fn(session); } catch (err) { console.error("[session] listener failed", err); } });
}

export function onSessionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const isCloud = () => session.mode === "cloud";
export const isAdmin = () => isCloud() && ["owner", "admin"].includes(session.family?.role);
export const isOwner = () => isCloud() && session.family?.role === "owner";
export const accountsAvailable = () => Boolean(session.backend);

/** Where Kinnest is being served from, for email links (works in a sub-folder on GitHub Pages). */
export const appUrl = () => `${location.origin}${location.pathname}`;

/** A link that opens Kinnest and joins a family with this invite code. */
export const inviteLink = (code) => `${appUrl()}?invite=${encodeURIComponent(code)}`;

export const ROLE_LABELS = { owner: "Owner", admin: "Admin", member: "Member" };
