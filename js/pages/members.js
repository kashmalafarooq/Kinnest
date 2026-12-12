/**
 * Family members: profiles, photos and a snapshot of what each person has on.
 */

import { html, render as paint, cx, resizeImage, sum } from "../core/utils.js";
import { formatDateShort, todayISO, addDaysISO, nextOccurrence, daysUntil, yearsAt, relativeDay, relativePhrase, money, formatMonthKey, currentMonthKey, formatTime } from "../core/format.js";
import * as store from "../core/store.js";
import { isOverdue, upcomingEvents, expensesInMonth, needsRefill } from "../core/selectors.js";
import { agendaItems } from "../core/agenda.js";
import { openModal } from "../ui/modal.js";
import { href, setParams } from "../core/router.js";
import { formModal, FieldError } from "../ui/form.js";
import { confirmDialog } from "../ui/confirm.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, avatar, MEMBER_COLORS, focusRecord, badge, ic } from "../ui/components.js";
import { delegate, combine, actorName, iconButton } from "../ui/kit.js";

export const RELATIONS = ["Mother", "Father", "Daughter", "Son", "Grandmother", "Grandfather", "Wife", "Husband", "Sister", "Brother", "Aunt", "Uncle", "Cousin", "Guardian", "Other"];
const MAX_PHOTO = 8 * 1024 * 1024;

/** Age in whole years today. */
export function ageOf(birthday) {
  if (!birthday || birthday > todayISO()) return null; // not born yet (or a typo in imported data)
  const next = nextOccurrence(birthday);
  const turning = yearsAt(birthday, next);
  return next === todayISO() ? turning : turning - 1;
}

export function openMemberForm(record = null) {
  const used = new Set(store.all("members").map((m) => m.color));
  const freeColor = MEMBER_COLORS.find((c) => !used.has(c.value))?.value ?? "terracotta";
  const isMe = record && store.getSettings().profile.memberId === record.id;
  formModal({
    title: record ? `Edit ${record.name.split(" ")[0]}'s profile` : "Add a family member",
    submitLabel: record ? "Save changes" : "Add to family",
    values: record ? { ...record, removePhoto: false, isMe } : { color: freeColor, isMe: false },
    fields: [
      { name: "name", label: "Full name", required: true, maxLength: 60, autofocus: true },
      { name: "relation", label: "Role in the family", type: "combo", options: RELATIONS, maxLength: 30, placeholder: "e.g. Daughter" },
      { name: "birthday", label: "Birthday", type: "date", validate: (v) => (v && v > todayISO() ? "A birthday can't be in the future." : ""), hint: "Shown in Important dates automatically." },
      { name: "phone", label: "Phone", type: "tel", maxLength: 25 },
      { name: "email", label: "Email", type: "email", maxLength: 80 },
      { name: "color", label: "Colour", type: "color", options: MEMBER_COLORS },
      {
        name: "photo", label: record?.avatar ? "Change photo" : "Photo", type: "file", accept: "image/png,image/jpeg,image/webp,image/gif",
        hint: "Optional · resized to a small square and stored in this browser.",
        validate: (f) => (!f ? "" : !f.type.startsWith("image/") ? "Choose an image file (JPG, PNG, WebP or GIF)." : f.size > MAX_PHOTO ? "Choose a photo under 8 MB." : ""),
      },
      ...(record?.avatar ? [{ name: "removePhoto", label: "Remove photo", type: "switch", switchLabel: "Remove the current photo" }] : []),
      { name: "isMe", label: "This is me", type: "switch", switchLabel: "This profile is me (used for “added by” and activity)", span: "full" },
      { name: "notes", label: "Notes", type: "textarea", rows: 2, maxLength: 300, placeholder: "Allergies, school, clothing sizes…" },
    ],
    onSubmit: async (v) => {
      const { photo, removePhoto, isMe: me, ...data } = v;
      if (photo) {
        try { data.avatar = await resizeImage(photo, 256); } catch { throw new FieldError("photo", "This image couldn't be read. Try a different file."); }
      } else if (removePhoto) {
        data.avatar = "";
      }
      let saved;
      if (record) {
        saved = store.update("members", record.id, data);
        toast.success(`${data.name.split(" ")[0]}'s profile updated.`);
      } else {
        saved = store.add("members", data, { activity: `${actorName()} added ${data.name} to the family`, icon: "members" });
        toast.success(`${data.name} joined ${store.getSettings().familyName}.`, { title: "Welcome!" });
      }
      const profile = store.getSettings().profile;
      if (me && profile.memberId !== saved.id) store.updateSettings({ profile: { memberId: saved.id, name: saved.name } });
      else if (!me && profile.memberId === saved.id) store.updateSettings({ profile: { memberId: "" } });
      else if (me) store.updateSettings({ profile: { name: saved.name } });
    },
  });
}

/** Remove a member and clean up every reference to them. */
async function removeMember(m) {
  const state = store.getState();
  // Everything that will stay but lose this person, for an honest warning.
  const count = (list, pick) => list.filter(pick).length;
  const has = (r) => r.memberIds.includes(m.id);
  const own = (r) => r.memberId === m.id;
  const refs = [
    [count(state.tasks, has), "task", "tasks"],
    [count(state.events, has), "event", "events"],
    [count(state.reminders, has), "reminder", "reminders"],
    [count(state.expenses, own), "expense", "expenses"],
    [count(state.medicines, own), "medicine", "medicines"],
    [count(state.appointments, own), "appointment", "appointments"],
    [count(state.documents, own), "document", "documents"],
  ].filter(([n]) => n).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  const list = refs.length > 1 ? `${refs.slice(0, -1).join(", ")} and ${refs.at(-1)}` : refs[0];
  const ok = await confirmDialog({
    title: `Remove ${m.name}?`,
    message: `Their profile and photo will be deleted. ${refs.length ? `Their ${list} will be kept, just no longer assigned to anyone. ` : ""}This can't be undone.`,
    confirmLabel: "Remove member",
  });
  if (!ok) return;
  store.removeMember(m.id, { activity: `${actorName()} removed ${m.name} from the family`, icon: "members" });
  toast.success(`${m.name} was removed.`);
}

/**
 * One person's profile: everything assigned to them across Kinnest, pulled
 * live from each module (schedule, tasks, medicines, documents, spending).
 */
export function openMemberProfile(m, { onClose } = {}) {
  const state = store.getState();
  const age = ageOf(m.birthday);
  const today = todayISO();
  const schedule = agendaItems(state, today, addDaysISO(today, 14), { memberId: m.id, layers: ["events", "appointments", "dates", "reminders"] }).slice(0, 6);
  const tasks = state.tasks.filter((t) => !t.completed && t.memberIds.includes(m.id))
    .sort((a, b) => (a.dueDate || "9999").localeCompare(b.dueDate || "9999"));
  const meds = state.medicines.filter((x) => x.active && x.memberId === m.id);
  const docs = state.documents.filter((d) => d.memberId === m.id);
  const spent = sum(expensesInMonth(state).filter((e) => e.memberId === m.id), (e) => e.amount);
  const nextBday = m.birthday ? nextOccurrence(m.birthday) : null;
  const linkOut = (route, params, label) => html`<a class="btn btn--ghost btn--sm" href="${href(route, params)}">${label}${ic("arrow-right", "icon--sm")}</a>`;
  const section = (title, count, more, body) => html`<section class="profile__section">
    <header class="profile__section-head"><h3>${title}${count !== null ? html` <span class="text-muted">${count}</span>` : ""}</h3>${more}</header>${body}</section>`;

  const modal = openModal({
    title: m.name,
    size: "lg",
    className: "profile-modal",
    onClose,
    body: html`<div class="profile">
      <div class="profile__hero">
        ${avatar(m, "lg")}
        <div class="profile__who">
          <p class="profile__role">${[m.relation, age !== null ? `${age} years old` : ""].filter(Boolean).join(" · ") || "Family member"}</p>
          ${nextBday ? html`<p class="profile__bday">${ic("dates", "icon--sm")}${daysUntil(nextBday) === 0 ? "Birthday today!" : `Birthday ${relativePhrase(nextBday)} (${formatDateShort(nextBday)}), turning ${yearsAt(m.birthday, nextBday)}`}</p>` : ""}
          <div class="profile__contact">
            ${m.phone ? html`<a class="btn btn--secondary btn--sm" href="tel:${m.phone.replace(/[^\d+]/g, "")}">${ic("phone", "icon--sm")}${m.phone}</a>` : ""}
            ${m.email ? html`<a class="btn btn--ghost btn--sm" href="mailto:${m.email}">${ic("mail", "icon--sm")}${m.email}</a>` : ""}
          </div>
        </div>
        <dl class="profile__stats">
          <div><dt>Open tasks</dt><dd class="numeric">${tasks.length}</dd></div>
          <div><dt>Medicines</dt><dd class="numeric">${meds.length}</dd></div>
          <div><dt>Paid this month</dt><dd class="numeric">${money(spent)}</dd></div>
        </dl>
      </div>
      <div class="profile__grid">
        ${section("Next two weeks", null, linkOut("calendar", { member: m.id, view: "week" }, "Calendar"), schedule.length
          ? html`<ul class="mini-list" role="list">${schedule.map((it) => html`<li><a class="mini-list__item" href="${href(it.route, it.params)}">
              ${ic(it.icon, "icon--sm mini-list__icon")}<span class="mini-list__title">${it.title}</span>
              <span class="mini-list__meta">${relativeDay(it.date)}${!it.allDay && it.time ? `, ${formatTime(it.time)}` : ""}</span></a></li>`)}</ul>`
          : html`<p class="text-sm text-muted">Nothing planned for ${m.name.split(" ")[0]}.</p>`)}
        ${section("Tasks", tasks.length, linkOut("tasks", { member: m.id }, "All tasks"), tasks.length
          ? html`<ul class="mini-list" role="list">${tasks.slice(0, 5).map((t) => html`<li><a class="mini-list__item" href="${href("tasks", { focus: t.id })}">
              ${ic("chores", "icon--sm mini-list__icon")}<span class="mini-list__title">${t.title}</span>
              <span class="${cx("mini-list__meta", isOverdue(t) && "text-danger")}">${t.dueDate ? (isOverdue(t) ? `Overdue · ${relativeDay(t.dueDate)}` : relativeDay(t.dueDate)) : "No date"}</span></a></li>`)}</ul>`
          : html`<p class="text-sm text-muted">No open tasks.</p>`)}
        ${section("Medicines", meds.length, linkOut("health", { member: m.id }, "Health"), meds.length
          ? html`<ul class="mini-list" role="list">${meds.map((x) => html`<li><a class="mini-list__item" href="${href("health", { focus: x.id })}">
              ${ic("medicine", "icon--sm mini-list__icon")}<span class="mini-list__title">${x.name}${x.dosage ? ` · ${x.dosage}` : ""}</span>
              <span class="${cx("mini-list__meta", needsRefill(x) && "text-danger")}">${needsRefill(x) ? "Refill soon" : `${x.stock} left`}</span></a></li>`)}</ul>`
          : html`<p class="text-sm text-muted">No medicines tracked.</p>`)}
        ${section("Documents", docs.length, linkOut("documents", { member: m.id }, "Documents"), docs.length
          ? html`<ul class="mini-list" role="list">${docs.slice(0, 5).map((d) => html`<li><a class="mini-list__item" href="${href("documents", { focus: d.id })}">
              ${ic("documents", "icon--sm mini-list__icon")}<span class="mini-list__title">${d.title}</span>
              <span class="mini-list__meta">${d.category}</span></a></li>`)}</ul>`
          : html`<p class="text-sm text-muted">No documents saved for ${m.name.split(" ")[0]}.</p>`)}
      </div>
      ${m.notes ? html`<p class="profile__notes">${m.notes}</p>` : ""}
      <p class="profile__footnote">“Paid this month” counts ${formatMonthKey(currentMonthKey())} expenses marked as paid by ${m.name.split(" ")[0]}.</p>
    </div>`,
    footer: html`<span class="modal__footer-spacer"></span>
      <button type="button" class="btn btn--secondary" data-close>Close</button>
      <button type="button" class="btn btn--primary" data-edit>${ic("edit")}Edit profile</button>`,
  });
  modal.dialog.querySelector("[data-edit]").addEventListener("click", () => { modal.close(); openMemberForm(store.find("members", m.id) ?? m); });
  return modal;
}

export function render({ el, params }) {
  paint(el, html`
    ${pageHeader({
      title: "Family members",
      description: "Everyone in the household. Assign people to chores, events and appointments across Kinnest.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("plus")}Add member</button>`,
    })}
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function card(m, state) {
    const me = state.settings.profile.memberId === m.id;
    const age = ageOf(m.birthday);
    const nextBday = m.birthday ? nextOccurrence(m.birthday) : null;
    const days = nextBday ? daysUntil(nextBday) : null;
    const openTasks = state.tasks.filter((t) => !t.completed && t.memberIds.includes(m.id));
    const late = openTasks.filter(isOverdue).length;
    const events = upcomingEvents(state, 7).filter((e) => e.memberIds.includes(m.id));
    const meds = state.medicines.filter((x) => x.active && x.memberId === m.id).length;
    return html`<article class="card member-card" data-id="${m.id}">
      <div class="member-card__actions">
        ${iconButton("edit", `Edit ${m.name}`, 'data-action="edit"')}
        ${iconButton("trash", `Remove ${m.name}`, 'data-action="delete"')}
      </div>
      <button type="button" class="member-card__open" data-action="profile" aria-label="Open ${m.name}'s profile">${avatar(m, "lg")}</button>
      <h2 class="member-card__name"><button type="button" class="member-card__link" data-action="profile">${m.name}</button></h2>
      <p class="member-card__role">${[m.relation, age !== null ? `${age} years` : ""].filter(Boolean).join(" · ") || "Family member"}${me ? html` ${badge("You", "brand")}` : ""}</p>
      ${days !== null ? html`<p class="${cx("member-card__bday", days <= 7 && "is-soon")}">${ic("dates", "icon--sm")}${days === 0 ? "Birthday today!" : days < 7 ? `Birthday ${relativePhrase(nextBday)} · ${formatDateShort(nextBday)}` : `Birthday ${relativePhrase(nextBday)}`}</p>` : ""}
      <dl class="member-card__stats">
        <div><dt>Open tasks</dt><dd><a href="${href("tasks", { member: m.id })}" class="${late ? "text-danger" : ""}">${openTasks.length}${late ? ` (${late} late)` : ""}</a></dd></div>
        <div><dt>This week</dt><dd><a href="${href("calendar", { view: "week", member: m.id })}">${events.length} ${events.length === 1 ? "event" : "events"}</a></dd></div>
        <div><dt>Medicines</dt><dd><a href="${href("health", { member: m.id })}">${meds}</a></dd></div>
      </dl>
      ${m.phone || m.email ? html`<div class="member-card__contact">
        ${m.phone ? html`<a class="btn btn--secondary btn--sm" href="tel:${m.phone.replace(/[^\d+]/g, "")}" aria-label="Call ${m.name}">${ic("phone", "icon--sm")}Call</a>` : ""}
        ${m.email ? html`<a class="btn btn--ghost btn--sm" href="mailto:${m.email}" aria-label="Email ${m.name}">${ic("mail", "icon--sm")}Email</a>` : ""}
      </div>` : ""}
      ${m.notes ? html`<p class="member-card__notes">${m.notes}</p>` : ""}
    </article>`;
  }

  function draw() {
    const state = store.getState();
    if (!state.members.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "members", title: "Add your family", message: "Start with yourself, then add everyone who lives with you. You can assign chores, events and appointments to each person.", action: { id: "add", label: "Add the first member", icon: "plus" } })}</div>`);
      return;
    }
    paint($("list"), html`<div class="member-grid">${state.members.map((m) => card(m, state))}
      <button type="button" class="member-card member-card--add" data-action="add">${ic("plus", "icon--lg")}<span>Add a family member</span></button>
    </div>`);
  }

  const off = combine(
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const m = id ? store.find("members", id) : null;
      switch (t.dataset.action) {
        case "add": openMemberForm(); break;
        case "edit": if (m) openMemberForm(m); break;
        case "delete": if (m) removeMember(m); break;
        case "profile": if (m) openMemberProfile(m); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "members", "tasks", "events", "medicines", "settings")) draw(); }),
  );

  draw();
  focusRecord(el, params.focus);
  // Arriving from a profile link (dashboard, calendar birthdays): open it.
  if (params.profile) {
    const m = store.find("members", params.profile);
    if (m) setTimeout(() => openMemberProfile(m, { onClose: () => setParams({ profile: "" }) }), 150);
  }
  // Arriving from "edit birthday" in Important dates: open the editor directly.
  if (params.edit && params.focus) {
    const m = store.find("members", params.focus);
    if (m) setTimeout(() => openMemberForm(m), 150);
  }
  return off;
}
