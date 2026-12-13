/**
 * Kinnest: the Supabase backend (accounts, family data, live sync, files).
 *
 * Implements the interface described in backend.js. Database rules live in
 * supabase/schema.sql; this file never decides who may see what, it only
 * asks, and Row Level Security answers.
 */

const PAGE = 1000;   // Supabase returns at most 1000 rows per request
const CHUNK = 200;   // rows per write request
const BUCKET = "documents";

function loadScript(src) {
  if (window.supabase?.createClient) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("Kinnest couldn't load its account service. Check your internet connection and reload."));
    document.head.appendChild(s);
  });
}

/** Turn Supabase / network errors into messages a family can act on. */
export function friendlyError(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return new Error(fallback);
  const msg = String(error.message || error.error_description || error || "");
  const lower = msg.toLowerCase();
  const map = [
    [/invalid login credentials/, "That email and password don't match. Check them and try again."],
    [/email not confirmed/, "Confirm your email first: open the link we sent you, then sign in."],
    [/user already registered|already been registered/, "There's already an account with this email. Sign in instead."],
    [/rate limit|too many requests|security purposes/, "Too many attempts in a short time. Wait a minute and try again."],
    [/password should be at least|weak password|password is too weak/, "Choose a stronger password: at least 8 characters, mixing letters and numbers."],
    [/same password|should be different/, "Your new password must be different from the old one."],
    [/failed to fetch|networkerror|network request failed|load failed/, "Can't reach Kinnest's server. Check your internet connection and try again."],
    [/jwt expired|invalid jwt|refresh token/, "Your session has expired. Please sign in again."],
    [/row-level security|permission denied|42501/, "You don't have permission to do that in this family."],
    [/payload too large|maximum allowed size|exceeded the maximum/, "That file is too large. Files must be 10 MB or smaller."],
    [/mime type|invalid_mime_type/, "This file type isn't supported. Use PDF, images, text, Word or Excel files."],
  ];
  for (const [re, text] of map) if (re.test(lower)) return Object.assign(new Error(text), { cause: error });
  // Messages raised by our own database functions are already written for people.
  if (error.code === "P0001" && msg) return new Error(msg);
  return Object.assign(new Error(msg && msg.length < 160 ? msg : fallback), { cause: error });
}

const must = ({ data, error }, fallback) => {
  if (error) throw friendlyError(error, fallback);
  return data;
};

const toUser = (u) => (u ? { id: u.id, email: u.email ?? "", name: u.user_metadata?.full_name ?? "" } : null);

export async function createSupabaseBackend({ url, key, scriptUrl }) {
  // Read anything the email link put in the address bar before the client consumes it.
  const startHash = location.hash;
  const linkParams = new URLSearchParams(startHash.replace(/^#\/?/, "").split("?").pop());
  const linkError = linkParams.get("error_description");
  const isRecovery = linkParams.get("type") === "recovery";

  await loadScript(scriptUrl);
  const client = window.supabase.createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "kinnest.auth" },
  });

  let recovery = isRecovery;
  const changeListeners = new Set();
  client.auth.onAuthStateChange((event, s) => {
    if (event === "PASSWORD_RECOVERY") recovery = true;
    changeListeners.forEach((fn) => fn(event, toUser(s?.user)));
  });

  const uid = async () => {
    const { data } = await client.auth.getSession();
    if (!data.session) throw new Error("Your session has expired. Please sign in again.");
    return data.session.user.id;
  };

  const auth = {
    /** Finish any email link, then report who is signed in. */
    async init() {
      const { data } = await client.auth.getSession();
      // Tidy the address bar: tokens and errors from email links shouldn't linger.
      if (/access_token|error_description|type=/.test(startHash)) history.replaceState(null, "", `${location.pathname}${location.search}#/dashboard`);
      return {
        user: toUser(data.session?.user),
        recovery: recovery && Boolean(data.session),
        linkError: linkError ? linkError.replace(/\+/g, " ") : null,
      };
    },
    async signUp({ name, email, password, redirectTo }) {
      const data = must(await client.auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: redirectTo } }), "Couldn't create your account.");
      // With email confirmation on, Supabase hides whether an address is taken by returning a user with no identities.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error("There's already an account with this email. Sign in instead.");
      }
      return { user: toUser(data.session?.user ?? null), needsConfirmation: !data.session };
    },
    async resendConfirmation(email, redirectTo) {
      must(await client.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } }), "Couldn't send the email again.");
    },
    async signIn({ email, password }) {
      const data = must(await client.auth.signInWithPassword({ email, password }), "Couldn't sign you in.");
      return toUser(data.user);
    },
    async signOut() {
      await client.auth.signOut({ scope: "local" });
    },
    async requestPasswordReset(email, redirectTo) {
      must(await client.auth.resetPasswordForEmail(email, { redirectTo }), "Couldn't send the reset email.");
    },
    async updatePassword(password) {
      must(await client.auth.updateUser({ password }), "Couldn't change your password.");
      recovery = false;
    },
    async updateProfile({ name }) {
      const data = must(await client.auth.updateUser({ data: { full_name: name } }), "Couldn't save your name.");
      return toUser(data.user);
    },
    async deleteAccount() {
      // Families that will be deleted with the account (owned, no one else in them) lose their files first.
      try {
        for (const f of await families.mine()) {
          if (f.role !== "owner") continue;
          if ((await families.members(f.id)).length === 1) await files.removeAll(f.id);
        }
      } catch { /* the account deletion below matters more */ }
      must(await client.rpc("delete_my_account"), "Couldn't delete your account.");
      await client.auth.signOut({ scope: "local" });
    },
    /** Notified when the session ends elsewhere (signed out, expired). */
    onChange(fn) {
      const wrapped = (event, user) => fn(event, user);
      changeListeners.add(wrapped);
      return () => changeListeners.delete(wrapped);
    },
  };

  const families = {
    async mine() {
      const me = await uid();
      const rows = must(await client.from("family_members").select("family_id, role, member_id, joined_at, families(name)").eq("user_id", me).order("joined_at"), "Couldn't load your families.");
      return rows.map((r) => ({ id: r.family_id, name: r.families?.name ?? "Family", role: r.role, memberId: r.member_id }));
    },
    async create({ name, settings = {}, myName = "", myMemberId = "" }) {
      return must(await client.rpc("create_family", { family_name: name, family_settings: settings, my_name: myName, my_member_id: myMemberId }), "Couldn't create the family.");
    },
    async previewInvite(code) {
      const rows = must(await client.rpc("preview_invite", { invite_code: code }), "Couldn't check that invite.");
      const r = rows?.[0];
      return r ? { familyName: r.family_name, role: r.role, expired: r.expired } : null;
    },
    async join(code, myName = "") {
      return must(await client.rpc("join_family", { invite_code: code, my_name: myName }), "Couldn't join the family.");
    },
    async members(fid) {
      const rows = must(await client.from("family_members").select("user_id, role, member_id, display_name, email, joined_at").eq("family_id", fid).order("joined_at"), "Couldn't load the family's members.");
      return rows.map((r) => ({ userId: r.user_id, name: r.display_name, email: r.email, role: r.role, memberId: r.member_id, joinedAt: r.joined_at }));
    },
    async linkMember(fid, memberId, myName = null) {
      must(await client.rpc("set_my_member_link", { fid, my_member_id: memberId ?? "", my_name: myName }), "Couldn't link your profile.");
    },
    async setRole(fid, userId, role) {
      must(await client.rpc("set_member_role", { fid, target: userId, new_role: role }), "Couldn't change their role.");
    },
    async remove(fid, userId) {
      must(await client.rpc("remove_family_member", { fid, target: userId }), "Couldn't remove them.");
    },
    async leave(fid) {
      must(await client.rpc("leave_family", { fid }), "Couldn't leave the family.");
    },
    async destroy(fid) {
      try { await files.removeAll(fid); } catch { /* the family's rows are what matter; files may already be gone */ }
      must(await client.rpc("delete_family", { fid }), "Couldn't delete the family.");
    },
    async createInvite(fid, role = "member") {
      const r = must(await client.rpc("create_invite", { fid, invite_role: role }), "Couldn't create an invite.");
      return { code: r.code, role: r.role, expiresAt: r.expires_at, uses: r.uses, maxUses: r.max_uses };
    },
    async invites(fid) {
      const rows = must(await client.from("family_invites").select("code, role, expires_at, uses, max_uses, created_at").eq("family_id", fid).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }), "Couldn't load invites.");
      return rows.map((r) => ({ code: r.code, role: r.role, expiresAt: r.expires_at, uses: r.uses, maxUses: r.max_uses }));
    },
    async revokeInvite(code) {
      must(await client.from("family_invites").delete().eq("code", code), "Couldn't revoke the invite.");
    },
    async updateSettings(fid, { name, settings }) {
      const patch = {};
      if (typeof name === "string" && name.trim()) patch.name = name.trim().slice(0, 80);
      if (settings) patch.settings = settings;
      if (!Object.keys(patch).length) return;
      must(await client.from("families").update(patch).eq("id", fid), "Couldn't save the family's settings.");
    },
  };

  const data = {
    async load(fid) {
      const fam = must(await client.from("families").select("name, settings").eq("id", fid).single(), "Couldn't open this family.");
      const records = [];
      for (let from = 0; ; from += PAGE) {
        const page = must(await client.from("records").select("collection, id, data").eq("family_id", fid).eq("deleted", false).range(from, from + PAGE - 1), "Couldn't load your family's data.");
        records.push(...page);
        if (page.length < PAGE) break;
      }
      return { name: fam.name, settings: fam.settings ?? {}, records };
    },
    async push(fid, upserts = [], deletes = []) {
      const rows = [
        ...upserts.map((u) => ({ family_id: fid, collection: u.collection, id: u.id, data: u.data, deleted: false })),
        ...deletes.map((d) => ({ family_id: fid, collection: d.collection, id: d.id, data: {}, deleted: true })),
      ];
      for (let i = 0; i < rows.length; i += CHUNK) {
        must(await client.from("records").upsert(rows.slice(i, i + CHUNK), { onConflict: "family_id,collection,id" }), "Couldn't save your changes.");
      }
    },
    /** Live updates from other family members. Returns an unsubscribe function. */
    subscribe(fid, { onRecord, onFamily, onMembers, onStatus }) {
      const channel = client
        .channel(`family:${fid}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "records", filter: `family_id=eq.${fid}` }, (p) => {
          const row = p.new && Object.keys(p.new).length ? p.new : p.old;
          if (!row?.collection) return;
          onRecord?.({ collection: row.collection, id: row.id, data: row.data, deleted: p.eventType === "DELETE" || row.deleted });
        })
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "families", filter: `id=eq.${fid}` }, (p) => {
          onFamily?.({ name: p.new.name, settings: p.new.settings ?? {} });
        })
        // Deletions can't be filtered server-side (and only carry the key), so filter here.
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "families" }, (p) => {
          if (p.old?.id === fid) onMembers?.({ type: "DELETE", userId: "*" });
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "family_members" }, (p) => {
          const row = p.new && Object.keys(p.new).length ? p.new : p.old;
          if (row?.family_id && row.family_id !== fid) return;
          onMembers?.({ type: p.eventType, userId: row?.user_id });
        })
        .subscribe((status) => onStatus?.(status === "SUBSCRIBED" ? "live" : status === "CLOSED" ? "closed" : "offline"));
      return () => client.removeChannel(channel);
    },
  };

  const files = {
    async upload(fid, docId, blob) {
      must(await client.storage.from(BUCKET).upload(`${fid}/${docId}`, blob, { upsert: true, contentType: blob.type || "application/octet-stream" }), "Couldn't upload the file.");
    },
    async download(fid, docId) {
      return must(await client.storage.from(BUCKET).download(`${fid}/${docId}`), "Couldn't open the file.");
    },
    async remove(fid, docIds) {
      if (!docIds.length) return;
      must(await client.storage.from(BUCKET).remove(docIds.map((id) => `${fid}/${id}`)), "Couldn't delete the file.");
    },
    async removeAll(fid) {
      const list = must(await client.storage.from(BUCKET).list(fid, { limit: 1000 }), "Couldn't list the family's files.");
      if (list.length) await files.remove(fid, list.map((f) => f.name));
    },
  };

  return { kind: "supabase", auth, families, data, files };
}
