/**
 * Kinnest: in-app account and family screens.
 *
 *   mountAccountPanel   Settings → Family & account (people, roles, invites, account)
 *   openInviteDialog    create and share an invite link
 *   openSwitchFamily    choose another family, or add one
 *   promptWhoAmI        after joining: "which family member are you?"
 *   showAccessLost      when you're removed from a family (or it's deleted)
 *   confirmSignOut      sign out, warning about unsent changes
 */

import { html, render as paint, raw, cx, initials } from "../core/utils.js";
import { icon } from "../core/icons.js";
import * as store from "../core/store.js";
import * as sync from "../core/sync.js";
import { session, onSessionChange, isAdmin, isOwner, isCloud, accountsAvailable, inviteLink, ROLE_LABELS } from "../core/backend.js";
import { openModal } from "../ui/modal.js";
import { formModal } from "../ui/form.js";
import { confirmDialog } from "../ui/confirm.js";
import { toast } from "../ui/toast.js";
import { delegate, combine } from "../ui/kit.js";
import { formatDate } from "../core/format.js";
import { loadMembers, linkMyProfile, signOut, leaveDemo, switchFamily, forgetFamily, listMyFamilies } from "./account.js";
import { MIN_PASSWORD } from "./auth-screens.js";

const ic = (name, className = "") => raw(icon(name, { className }));
const isoDay = (iso) => String(iso).slice(0, 10);

async function copyText(text, what = "Link") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied.`);
  } catch {
    // Clipboard blocked (e.g. not a secure context): let the person copy it by hand.
    window.prompt(`Copy this ${what.toLowerCase()}:`, text);
  }
}

/* ------------------------------------------------------------ Dialogs --- */

/** Create an invite and show the link, code and share options. */
export async function openInviteDialog({ onClose } = {}) {
  if (!isAdmin()) {
    toast.info("Ask an admin in your family to invite people.");
    return;
  }
  const body = document.createElement("div");
  const modal = openModal({
    title: `Invite someone to ${session.family.name}`,
    description: "They'll make a free account (or sign in) and join straight away. The link works for 7 days and up to 20 people.",
    body,
    footer: html`<button type="button" class="btn btn--secondary" data-close>Done</button>`,
    onClose,
  });

  const draw = (state) => paint(body, html`
    <div class="invite">
      <div class="segmented" role="radiogroup" aria-label="Join as">
        ${["member", "admin"].map((r) => html`<label class="segmented__option"><input type="radio" name="invite-role" value="${r}" ${raw(state.role === r ? "checked" : "")}><span>${r === "member" ? "Member" : "Admin"}</span></label>`)}
      </div>
      <p class="text-sm text-muted">${state.role === "admin" ? "Admins can also invite people, change roles and remove people." : "Members can see and edit everything in the family, but can't manage who has access."}</p>
      ${state.loading ? html`<div class="invite__box is-loading" aria-busy="true"><span class="spinner" aria-hidden="true"></span><span>Creating link…</span></div>`
        : state.error ? html`<p class="form__error" role="alert">${state.error}</p><button type="button" class="btn btn--secondary btn--sm" data-retry>Try again</button>`
        : html`
          <div class="invite__box">
            <label class="field__label" for="invite-link">Invite link</label>
            <div class="invite__row">
              <input class="input" id="invite-link" readonly value="${inviteLink(state.invite.code)}">
              <button type="button" class="btn btn--primary" data-copy-link>${ic("copy")}Copy</button>
            </div>
            <p class="invite__code">Or share the code <strong>${state.invite.code}</strong>, to enter under “Join with an invite code”.</p>
            <div class="invite__share">
              ${navigator.share ? html`<button type="button" class="btn btn--secondary btn--sm" data-share>${ic("arrow-right")}Share…</button>` : ""}
              <a class="btn btn--secondary btn--sm" href="${`https://wa.me/?text=${encodeURIComponent(shareText(state.invite.code))}`}" target="_blank" rel="noopener">WhatsApp</a>
              <a class="btn btn--secondary btn--sm" href="${`mailto:?subject=${encodeURIComponent(`Join ${session.family.name} on Kinnest`)}&body=${encodeURIComponent(shareText(state.invite.code))}`}">${ic("mail")}Email</a>
            </div>
          </div>`}
    </div>`);

  const state = { role: "member", loading: true, invite: null, error: "" };
  const create = async () => {
    Object.assign(state, { loading: true, error: "" });
    draw(state);
    try {
      state.invite = await session.backend.families.createInvite(session.family.id, state.role);
    } catch (err) {
      state.error = err.message;
    }
    state.loading = false;
    if (document.contains(body)) draw(state);
  };
  body.addEventListener("change", (e) => {
    if (e.target.name !== "invite-role") return;
    state.role = e.target.value;
    create();
  });
  body.addEventListener("click", (e) => {
    if (e.target.closest("[data-copy-link]")) copyText(inviteLink(state.invite.code));
    if (e.target.closest("[data-retry]")) create();
    if (e.target.closest("[data-share]")) navigator.share({ title: `Join ${session.family.name} on Kinnest`, text: shareText(state.invite.code), url: inviteLink(state.invite.code) }).catch(() => {});
  });
  await create();
  return modal;
}

const shareText = (code) => `Join ${session.family.name} on Kinnest, our family organiser: ${inviteLink(code)} (or use the invite code ${code})`;

export async function openSwitchFamily() {
  const body = document.createElement("div");
  paint(body, html`<p class="text-muted" role="status">Loading your families…</p>`);
  openModal({ title: "Your families", size: "sm", body });
  let families = [];
  try {
    families = await listMyFamilies();
  } catch (err) {
    paint(body, html`<p class="form__error" role="alert">${err.message}</p>`);
    return;
  }
  paint(body, html`
    <ul class="family-list" role="list">
      ${families.map((f) => html`
        <li><button type="button" class="${cx("family-list__item", f.id === session.family.id && "is-current")}" data-family="${f.id}" ${raw(f.id === session.family.id ? 'aria-current="true"' : "")}>
          <span class="avatar avatar--sm avatar--terracotta">${initials(f.name)}</span>
          <span class="family-list__text"><strong>${f.name}</strong><span>${ROLE_LABELS[f.role]}</span></span>
          ${f.id === session.family.id ? ic("check", "icon--sm") : ""}
        </button></li>`)}
    </ul>
    <button type="button" class="btn btn--secondary btn--block" data-family="new">${ic("plus")}Start or join another family</button>`);
  body.addEventListener("click", (e) => {
    const b = e.target.closest("[data-family]");
    if (!b || b.dataset.family === session.family.id) return;
    b.classList.add("is-loading");
    switchFamily(b.dataset.family);
  });
}

/** After joining, ask which of the family's member profiles is you. */
export function promptWhoAmI({ force = false } = {}) {
  if (!isCloud()) return;
  if (!force && store.getSettings().profile.memberId) return;
  const members = store.all("members");
  const taken = new Set(session.members.filter((m) => m.userId !== session.user.id).map((m) => m.memberId).filter(Boolean));
  const body = document.createElement("div");
  paint(body, html`
    <p class="text-muted">Pick your profile so your name shows on things you add, and chores assigned to you find you.</p>
    <ul class="family-list" role="list">
      ${members.map((m) => html`
        <li><button type="button" class="family-list__item" data-member="${m.id}">
          <span class="avatar avatar--sm avatar--${m.color}">${m.avatar ? html`<img src="${m.avatar}" alt="">` : initials(m.name)}</span>
          <span class="family-list__text"><strong>${m.name}</strong><span>${[m.relation, taken.has(m.id) ? "already linked to someone's login" : ""].filter(Boolean).join(" · ")}</span></span>
        </button></li>`)}
    </ul>
    <button type="button" class="btn btn--secondary btn--block" data-member="__new">${ic("plus")}I'm not listed, add me</button>`);
  const modal = openModal({
    title: `Welcome to ${session.family.name}`,
    description: "Which one is you?",
    size: "sm",
    body,
    footer: html`<button type="button" class="btn btn--ghost" data-close>Skip for now</button>`,
  });
  body.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-member]");
    if (!b) return;
    let id = b.dataset.member;
    if (id === "__new") {
      const me = store.add("members", { name: session.user.name || session.user.email.split("@")[0], relation: "" }, { activity: `${session.user.name || "Someone"} joined the family`, icon: "members" });
      id = me.id;
    }
    modal.close();
    try {
      await linkMyProfile(id);
      toast.success(`You're linked to ${store.find("members", id)?.name ?? "your profile"}.`);
    } catch (err) {
      toast.error(err.message, { title: "Couldn't link your profile" });
    }
  });
}

/** You were removed from this family, or it was deleted: explain, then reopen. */
export function showAccessLost() {
  const fid = session.family.id;
  sync.stop();
  openModal({
    title: "You no longer have access",
    description: `You've been removed from ${session.family.name}, or the family was deleted. Its records have been removed from this device.`,
    size: "sm",
    dismissible: false,
    body: "",
    footer: html`<button type="button" class="btn btn--primary" data-ok>OK</button>`,
  }).dialog.querySelector("[data-ok]").addEventListener("click", () => forgetFamily(fid));
}

export async function confirmSignOut() {
  const pending = sync.pendingCount();
  if (pending) {
    const ok = await signOut();
    if (ok) return;
    const force = await confirmDialog({
      title: "Some changes haven't been sent",
      message: `${pending} ${pending === 1 ? "change" : "changes"} made on this device couldn't reach the cloud (are you offline?). If you sign out now, ${pending === 1 ? "it" : "they"} will be lost.`,
      confirmLabel: "Sign out anyway",
      cancelLabel: "Stay signed in",
    });
    if (force) await signOut({ force: true, skipFlush: true });
    return;
  }
  await signOut();
}

function changePasswordDialog() {
  formModal({
    title: "Change password",
    size: "sm",
    submitLabel: "Save password",
    fields: [
      { name: "password", label: "New password", type: "password", required: true, autocomplete: "new-password", maxLength: 72, hint: `At least ${MIN_PASSWORD} characters, mixing letters and numbers.`,
        validate: (v) => (v.length < MIN_PASSWORD ? `Use at least ${MIN_PASSWORD} characters.` : /^(?:[a-z]+|[0-9]+)$/i.test(v) ? "Mix letters with numbers or symbols." : "") },
      { name: "confirm", label: "Type it again", type: "password", required: true, autocomplete: "new-password", maxLength: 72, validate: (v, all) => (v !== all.password ? "The passwords don't match." : "") },
    ],
    onSubmit: async (v) => {
      await session.backend.auth.updatePassword(v.password);
      toast.success("Your password was changed.");
    },
  });
}

/* ------------------------------------------------------ Settings panel --- */

/** Settings → Family & account. Returns a cleanup function. */
export function mountAccountPanel(el) {
  if (!isCloud()) {
    paint(el, html`
      <section class="card settings-card account-cta">
        <header class="card__header"><div><h2 class="card__title">Save your family online</h2>
          <p class="card__subtitle">You're exploring Kinnest without an account, so everything is saved in this browser only.</p></div></header>
        <ul class="plain-list text-sm text-muted">
          <li>Create a free account to keep your family's records safely in the cloud.</li>
          <li>Invite your family: everyone signs in on their own phone or computer and sees changes as they happen.</li>
          <li>When you start your family space, you can bring along what you've added here (not the demo family).</li>
        </ul>
        <div class="settings-card__actions settings-card__actions--start">
          <button type="button" class="btn btn--primary" data-cta="signup">Create a free account</button>
          <button type="button" class="btn btn--secondary" data-cta="signin">Sign in</button>
        </div>
      </section>`);
    return delegate(el, "click", "[data-cta]", (e, t) => leaveDemo(t.dataset.cta));
  }

  const ui = { invites: null, invitesError: "", loadingMembers: !session.members.length };

  function membersCard() {
    const admin = isAdmin();
    const profiles = store.all("members");
    const nameOf = (id) => profiles.find((p) => p.id === id)?.name;
    return html`
      <section class="card settings-card">
        <header class="card__header">
          <div><h2 class="card__title">People with access</h2>
            <p class="card__subtitle">Everyone here can see and edit all of ${session.family.name}'s records. ${admin ? "" : "Only admins can invite or remove people."}</p></div>
          ${admin ? html`<button type="button" class="btn btn--primary btn--sm" data-act="invite">${ic("plus", "icon--sm")}Invite</button>` : ""}
        </header>
        ${ui.loadingMembers ? html`<p class="text-muted" role="status">Loading…</p>` : html`
        <ul class="people-list" role="list">
          ${session.members.map((m) => {
            const me = m.userId === session.user.id;
            const linked = nameOf(m.memberId);
            const shown = m.name || linked || m.email;
            return html`<li class="people-list__item">
              <span class="avatar avatar--sm avatar--${profiles.find((p) => p.id === m.memberId)?.color ?? "slate"}">${initials(shown)}</span>
              <span class="people-list__text">
                <strong>${shown}${me ? html` <span class="text-muted">(you)</span>` : ""}</strong>
                <span>${[m.email, linked && linked !== shown ? `profile: ${linked}` : ""].filter(Boolean).join(" · ")}</span>
              </span>
              ${admin && !me && m.role !== "owner"
                ? html`<label class="sr-only" for="role-${m.userId}">Role for ${shown}</label>
                  <select class="select select--sm people-list__role" id="role-${m.userId}" data-role-for="${m.userId}">
                    ${["member", "admin"].map((r) => html`<option value="${r}" ${raw(m.role === r ? "selected" : "")}>${ROLE_LABELS[r]}</option>`)}
                  </select>
                  <button type="button" class="btn btn--ghost btn--icon btn--sm" data-remove="${m.userId}" aria-label="Remove ${shown} from the family">${ic("trash")}</button>`
                : html`<span class="${cx("badge", m.role === "owner" && "badge--brand")}">${ROLE_LABELS[m.role]}</span>`}
            </li>`;
          })}
        </ul>`}
      </section>`;
  }

  function invitesCard() {
    if (!isAdmin()) return "";
    const list = ui.invites;
    return html`
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Open invites</h2>
          <p class="card__subtitle">Links that can still be used to join. Revoke one if it was shared by mistake.</p></div></header>
        ${ui.invitesError ? html`<p class="form__error" role="alert">${ui.invitesError}</p>`
          : !list ? html`<p class="text-muted" role="status">Loading…</p>`
          : !list.length ? html`<p class="text-sm text-muted">No open invites. Use “Invite” above to create a link.</p>`
          : html`<ul class="people-list" role="list">
            ${list.map((i) => html`<li class="people-list__item">
              <span class="icon-badge">${ic("mail")}</span>
              <span class="people-list__text"><strong class="invite-code">${i.code}</strong><span>${ROLE_LABELS[i.role]} · used ${i.uses} of ${i.maxUses} · expires ${formatDate(isoDay(i.expiresAt))}</span></span>
              <button type="button" class="btn btn--secondary btn--sm" data-copy-invite="${i.code}">${ic("copy", "icon--sm")}Copy link</button>
              <button type="button" class="btn btn--ghost btn--sm" data-revoke="${i.code}">Revoke</button>
            </li>`)}
          </ul>`}
      </section>`;
  }

  function accountCard() {
    return html`
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Your account</h2>
          <p class="card__subtitle">Signed in as <strong>${session.user.email}</strong> · ${ROLE_LABELS[session.family.role]} of ${session.family.name}</p></div></header>
        <dl class="storage-facts">
          <div><dt>Sync</dt><dd>${{ synced: "Up to date. Changes reach your family within a second or two.", syncing: "Saving changes…", offline: "Offline. Changes are saved on this device and sent when you reconnect.", error: "Some changes couldn't be sent yet. Kinnest keeps trying.", idle: "Starting…" }[session.sync]}</dd></div>
        </dl>
        <div class="settings-actions">
          <div class="settings-action">
            <div><p class="settings-action__title">Which family member are you?</p><p class="settings-action__text">${store.find("members", store.getSettings().profile.memberId)?.name ?? "Not linked yet"}. Used for “added by”, your posts and chores assigned to you.</p></div>
            <button type="button" class="btn btn--secondary" data-act="whoami">Change</button>
          </div>
          <div class="settings-action">
            <div><p class="settings-action__title">Password</p><p class="settings-action__text">Change the password you sign in with.</p></div>
            <button type="button" class="btn btn--secondary" data-act="password">Change password</button>
          </div>
          <div class="settings-action">
            <div><p class="settings-action__title">Families</p><p class="settings-action__text">Switch to another family, or start or join one.</p></div>
            <button type="button" class="btn btn--secondary" data-act="switch">Switch family</button>
          </div>
          <div class="settings-action">
            <div><p class="settings-action__title">Sign out</p><p class="settings-action__text">Removes ${session.family.name}'s records from this device. They stay safe in your account.</p></div>
            <button type="button" class="btn btn--secondary" data-act="signout">${ic("logout")}Sign out</button>
          </div>
        </div>
      </section>
      <section class="card settings-card settings-card--danger">
        <header class="card__header"><div><h2 class="card__title">Leave or delete</h2><p class="card__subtitle">These can't be undone.</p></div></header>
        <div class="settings-actions">
          ${isOwner() ? html`
            <div class="settings-action">
              <div><p class="settings-action__title">Delete ${session.family.name}</p><p class="settings-action__text">Deletes the family, every record and file in it, and removes everyone's access.</p></div>
              <button type="button" class="btn btn--danger" data-act="delete-family">${ic("trash")}Delete family</button>
            </div>` : html`
            <div class="settings-action">
              <div><p class="settings-action__title">Leave ${session.family.name}</p><p class="settings-action__text">You'll lose access to its records. Someone can invite you again later.</p></div>
              <button type="button" class="btn btn--danger" data-act="leave">Leave family</button>
            </div>`}
          <div class="settings-action">
            <div><p class="settings-action__title">Delete my account</p><p class="settings-action__text">Deletes your login. Families you own pass to another member, or are deleted if you're the only one.</p></div>
            <button type="button" class="btn btn--danger" data-act="delete-account">Delete account</button>
          </div>
        </div>
      </section>`;
  }

  function draw() {
    if (!document.contains(el)) return;
    paint(el, html`<div class="stack">${membersCard()}${invitesCard()}${accountCard()}</div>`);
  }

  async function refreshMembers() {
    try {
      await loadMembers();
    } catch (err) {
      toast.error(err.message);
    }
    ui.loadingMembers = false;
    draw();
  }

  async function refreshInvites() {
    if (!isAdmin()) return;
    try {
      ui.invites = await session.backend.families.invites(session.family.id);
      ui.invitesError = "";
    } catch (err) {
      ui.invitesError = err.message;
    }
    draw();
  }

  async function run(fn, success) {
    try {
      await fn();
      if (success) toast.success(success);
    } catch (err) {
      toast.error(err.message);
    }
  }

  const off = combine(
    delegate(el, "click", "[data-act]", async (e, t) => {
      switch (t.dataset.act) {
        case "invite": openInviteDialog({ onClose: refreshInvites }); break;
        case "whoami": promptWhoAmI({ force: true }); break;
        case "password": changePasswordDialog(); break;
        case "switch": openSwitchFamily(); break;
        case "signout": confirmSignOut(); break;
        case "leave":
          if (await confirmDialog({ title: `Leave ${session.family.name}?`, message: "You'll lose access to the family's records on every device. Someone in the family can invite you again.", confirmLabel: "Leave family" })) {
            await run(async () => {
              await session.backend.families.leave(session.family.id);
              await forgetFamily(session.family.id);
            });
          }
          break;
        case "delete-family":
          if (await confirmDialog({ title: `Delete ${session.family.name}?`, message: `This permanently deletes every record and document file in ${session.family.name}, and removes access for all ${session.members.length} ${session.members.length === 1 ? "person" : "people"}. Export a backup first if you might need anything. This can't be undone.`, confirmLabel: "Delete family forever" })) {
            await run(async () => {
              const fid = session.family.id;
              sync.stop();
              await session.backend.families.destroy(fid);
              await forgetFamily(fid);
            });
          }
          break;
        case "delete-account":
          if (await confirmDialog({ title: "Delete your account?", message: `Your login is deleted and you're signed out everywhere. ${isOwner() ? `${session.family.name} passes to another member, or is deleted with all its records if you're its only member.` : ""} This can't be undone.`, confirmLabel: "Delete my account" })) {
            await run(async () => {
              sync.stop();
              await session.backend.auth.deleteAccount();
              await signOut({ skipFlush: true });
            });
          }
          break;
      }
    }),
    delegate(el, "change", "[data-role-for]", async (e, t) => {
      await run(() => session.backend.families.setRole(session.family.id, t.dataset.roleFor, t.value), "Role updated.");
      refreshMembers();
    }),
    delegate(el, "click", "[data-remove]", async (e, t) => {
      const m = session.members.find((x) => x.userId === t.dataset.remove);
      const name = m?.name || m?.email || "this person";
      if (!(await confirmDialog({ title: `Remove ${name}?`, message: `${name} will lose access to ${session.family.name} on all their devices. Their family member profile and the records they added stay.`, confirmLabel: "Remove" }))) return;
      await run(() => session.backend.families.remove(session.family.id, t.dataset.remove), `${name} was removed.`);
      refreshMembers();
    }),
    delegate(el, "click", "[data-copy-invite]", (e, t) => copyText(inviteLink(t.dataset.copyInvite))),
    delegate(el, "click", "[data-revoke]", async (e, t) => {
      await run(() => session.backend.families.revokeInvite(t.dataset.revoke), "Invite revoked. The link no longer works.");
      refreshInvites();
    }),
    onSessionChange(() => draw()),
    store.subscribe((ev) => { if (store.touches(ev, "members", "settings")) draw(); }),
  );

  draw();
  refreshMembers();
  refreshInvites();
  return off;
}

/** For the top bar: is there anything account-related to show? */
export const showAccountUI = () => accountsAvailable();
