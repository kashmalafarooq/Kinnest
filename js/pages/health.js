/**
 * Medicine & appointments: an organiser for the family's medicines,
 * refills and doctor visits. It does not give medical advice.
 */

import { html, render as paint, cx, debounce, matches, sortBy } from "../core/utils.js";
import { todayISO, formatDate, formatDateShort, relativeDay, formatTime, daysUntil, parseISODate, monthName, toTimestamp } from "../core/format.js";
import * as store from "../core/store.js";
import { memberById, needsRefill, upcomingAppointments } from "../core/selectors.js";
import { setParams, href } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, statCard, filterChips, searchInput, avatar, memberOptions, focusRecord, badge, ic } from "../ui/components.js";
import { delegate, combine, actorName, deleteWithUndo, toolbarSelect, iconButton, tabs, bindTabKeys } from "../ui/kit.js";
import { openGroceriesFor } from "../core/links.js";
import { addToShoppingList, remindAbout } from "../ui/connections.js";

const FREQUENCIES = ["Once daily", "Twice daily", "Three times daily", "Every morning", "Every night", "Every other day", "Weekly", "As needed"];
const SPECIALTIES = ["General physician", "Paediatrician", "Dentist", "Cardiologist", "Dermatologist", "Eye specialist", "ENT specialist", "Gynaecologist", "Orthopaedic", "Physiotherapist"];
const STATUS = { upcoming: { label: "Upcoming", tone: "info" }, completed: { label: "Done", tone: "success" }, cancelled: { label: "Cancelled", tone: "" } };

const firstName = (id) => memberById(store.getState(), id)?.name.split(" ")[0] ?? "";

export function openMedicineForm(record = null, defaults = {}) {
  formModal({
    title: record ? "Edit medicine" : "Add a medicine",
    description: "Copy the details from the prescription or pharmacy label.",
    submitLabel: record ? "Save changes" : "Add medicine",
    values: record ?? { frequency: "Once daily", startDate: todayISO(), stock: 0, refillAt: 5, active: true, ...defaults },
    fields: [
      { name: "name", label: "Medicine", required: true, maxLength: 60, placeholder: "Name on the label", autofocus: true },
      { name: "memberId", label: "For", type: "member", required: true, options: memberOptions(store.all("members")) },
      { name: "dosage", label: "Dose", maxLength: 60, placeholder: "e.g. 5 mg · 1 tablet" },
      { name: "frequency", label: "How often", type: "combo", options: FREQUENCIES, maxLength: 40 },
      { name: "stock", label: "Doses left", type: "number", min: 0, integer: true, hint: "Tablets, sachets or doses at home." },
      { name: "refillAt", label: "Remind me to refill at", type: "number", min: 0, integer: true, suffix: "left" },
      { name: "startDate", label: "Started", type: "date" },
      { name: "endDate", label: "Course ends", type: "date", validate: (v, all) => (v && all.startDate && v < all.startDate ? "The end date must be after the start date." : "") },
      { name: "refillDate", label: "Next refill / prescription renewal", type: "date" },
      { name: "active", label: "Status", type: "switch", switchLabel: "Currently taking this" },
      { name: "notes", label: "Notes from the doctor or pharmacist", type: "textarea", rows: 2, maxLength: 300, placeholder: "e.g. Take after breakfast" },
    ],
    onSubmit: (v) => {
      if (record) {
        store.update("medicines", record.id, v);
        toast.success(`${v.name} updated.`);
      } else {
        store.add("medicines", v, { activity: `${actorName()} added ${v.name} for ${firstName(v.memberId)}`, icon: "medicine" });
        toast.success(`${v.name} added for ${firstName(v.memberId)}.`, { title: "Saved" });
      }
    },
  });
}

export function openAppointmentForm(record = null, defaults = {}) {
  formModal({
    title: record ? "Edit appointment" : "New appointment",
    submitLabel: record ? "Save changes" : "Add appointment",
    values: record ?? { date: todayISO(), status: "upcoming", ...defaults },
    fields: [
      { name: "title", label: "Reason for the visit", required: true, maxLength: 80, placeholder: "e.g. Dental check-up", autofocus: true },
      { name: "memberId", label: "For", type: "member", required: true, options: memberOptions(store.all("members")) },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "time", label: "Time", type: "time" },
      { name: "doctor", label: "Doctor", maxLength: 60, placeholder: "e.g. Dr. Ayesha Malik" },
      { name: "specialty", label: "Specialty", type: "combo", options: SPECIALTIES, maxLength: 40 },
      { name: "hospital", label: "Clinic or hospital", maxLength: 80 },
      { name: "phone", label: "Clinic phone", type: "tel", maxLength: 25 },
      { name: "address", label: "Address", maxLength: 120, span: "full" },
      { name: "status", label: "Status", type: "segmented", options: [{ value: "upcoming", label: "Upcoming" }, { value: "completed", label: "Done" }, { value: "cancelled", label: "Cancelled" }], span: "full" },
      { name: "notes", label: "Notes", type: "textarea", rows: 2, maxLength: 400, placeholder: "What to bring, questions to ask, follow-up instructions" },
    ],
    onSubmit: (v) => {
      if (v.status === "upcoming" && v.date < todayISO()) {
        throw Object.assign(new Error("This date has passed. Mark the appointment as done or cancelled, or choose a new date."), { field: "date" });
      }
      if (record) {
        store.update("appointments", record.id, v);
        toast.success("Appointment updated.");
      } else {
        store.add("appointments", v, { activity: `${actorName()} scheduled ${v.title} for ${firstName(v.memberId)}`, icon: "medicine" });
        toast.success(`${formatDateShort(v.date)}${v.time ? ` at ${formatTime(v.time)}` : ""}${v.doctor ? ` with ${v.doctor}` : ""}`, { title: "Appointment added" });
      }
    },
  });
}

function openRestock(m) {
  formModal({
    title: `Restock ${m.name}`,
    size: "sm",
    values: { added: "", refillDate: "" },
    fields: [
      { name: "added", label: "Doses added", type: "number", required: true, min: 1, integer: true, autofocus: true, hint: `Currently ${m.stock} left.` },
      { name: "refillDate", label: "Next refill date", type: "date", hint: "Optional" },
    ],
    submitLabel: "Update stock",
    onSubmit: (v) => {
      store.update("medicines", m.id, { stock: m.stock + v.added, refillDate: v.refillDate }, { activity: `${actorName()} restocked ${m.name}`, icon: "medicine" });
      toast.success(`${m.name}: ${m.stock + v.added} doses now at home.`);
    },
  });
}

export function render({ el, params }) {
  const ui = {
    tab: params.tab === "appointments" ? "appointments" : "medicines",
    q: "",
    member: params.member || "all",
    medFilter: "active",
    apptFilter: "upcoming",
  };
  if (params.focus) {
    const a = store.find("appointments", params.focus);
    if (a) { ui.tab = "appointments"; ui.apptFilter = a.status === "upcoming" ? "upcoming" : "past"; }
    const m = store.find("medicines", params.focus);
    if (m) { ui.tab = "medicines"; if (!m.active) ui.medFilter = "all"; }
  }

  paint(el, html`
    ${pageHeader({
      title: "Medicine & appointments",
      description: "Keep track of who takes what, when to refill, and upcoming doctor visits.",
      actions: html`<span data-region="add"></span>`,
    })}
    <div class="notice" role="note">${ic("info")}<div class="notice__body"><p>Kinnest is an organiser, not medical advice. Always follow your doctor's or pharmacist's instructions. In an emergency, call your local emergency number.</p></div></div>
    <div data-region="tabs"></div>
    <section class="stats-grid" data-region="stats" aria-label="Health summary"></section>
    <div class="toolbar">
      ${searchInput("Search…")}
      <div data-region="chips"></div>
      <span class="toolbar__spacer"></span>
      <div data-region="member"></div>
    </div>
    <div role="tabpanel" data-region="panel"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function medicineCard(m) {
    const who = memberById(store.getState(), m.memberId);
    const refill = needsRefill(m);
    const pct = m.refillAt > 0 ? Math.min(1, m.stock / (m.refillAt * 3)) : 1;
    const ended = m.endDate && daysUntil(m.endDate) < 0;
    const onList = refill ? openGroceriesFor(store.getState(), "medicines", m.id)[0] : null;
    return html`<article class="${cx("card med-card", !m.active && "is-inactive", refill && "is-alert")}" data-id="${m.id}">
      <header class="med-card__head">
        ${avatar(who, "sm")}
        <div class="med-card__title">
          <h3>${m.name}</h3>
          <p>${[m.dosage, m.frequency].filter(Boolean).join(" · ")}</p>
        </div>
        <div class="list-item__actions">
          ${iconButton("edit", `Edit ${m.name}`, 'data-action="edit-med"')}
          ${iconButton("trash", `Delete ${m.name}`, 'data-action="delete-med"')}
        </div>
      </header>
      <div class="med-card__stock">
        <div class="bar-row__top"><span class="${refill ? "text-danger" : ""}">${m.stock} ${m.stock === 1 ? "dose" : "doses"} left</span><span class="text-muted">Refill at ${m.refillAt}</span></div>
        <div class="${cx("progress", refill ? "progress--danger" : pct < 0.5 ? "progress--warning" : "progress--success")}" role="progressbar" aria-label="Stock of ${m.name}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct * 100)}"><div class="progress__bar" style="width:${Math.round(pct * 100)}%"></div></div>
      </div>
      <dl class="med-card__facts">
        <div><dt>For</dt><dd>${who ? who.name.split(" ")[0] : "—"}</dd></div>
        ${m.refillDate ? html`<div><dt>Refill by</dt><dd class="${daysUntil(m.refillDate) <= 3 ? "text-danger" : ""}">${relativeDay(m.refillDate)}</dd></div>` : ""}
        ${m.endDate ? html`<div><dt>${ended ? "Ended" : "Ends"}</dt><dd>${formatDate(m.endDate)}</dd></div>` : ""}
      </dl>
      ${m.notes ? html`<p class="med-card__notes">${m.notes}</p>` : ""}
      <footer class="med-card__actions">
        ${m.active ? html`
          <button type="button" class="btn btn--secondary btn--sm" data-action="dose" ${m.stock <= 0 ? html`disabled` : ""}>${ic("check", "icon--sm")}Dose taken</button>
          <button type="button" class="btn btn--ghost btn--sm" data-action="restock">${ic("plus", "icon--sm")}Restock</button>
          ${refill ? badge("Refill soon", "danger", true) : ""}
          ${refill ? (onList
            ? html`<a class="badge badge--info badge--link" href="${href("groceries", { focus: onList.id })}">${ic("groceries", "icon--sm")}On the list</a>`
            : html`<button type="button" class="btn btn--ghost btn--sm" data-action="shop">${ic("groceries", "icon--sm")}Add to list</button>`) : ""}`
        : html`${badge(ended ? "Course finished" : "Not taking", "")}<button type="button" class="btn btn--ghost btn--sm" data-action="resume">Mark as taking again</button>`}
      </footer>
    </article>`;
  }

  function apptRow(a) {
    const who = memberById(store.getState(), a.memberId);
    const d = parseISODate(a.date);
    const st = STATUS[a.status] ?? STATUS.upcoming;
    const overdue = a.status === "upcoming" && daysUntil(a.date) < 0;
    return html`<li class="${cx("list-item appt", a.status !== "upcoming" && "is-past")}" data-id="${a.id}">
      <span class="${cx("date-tile", a.status !== "upcoming" && "date-tile--muted", overdue && "date-tile--danger")}" aria-hidden="true">
        <span class="date-tile__day">${d.getDate()}</span><span class="date-tile__month">${monthName(d.getMonth(), false)}</span>
      </span>
      <div class="list-item__main">
        <p class="list-item__title">${a.title}${who ? html` <span class="list-item__qty">· ${who.name.split(" ")[0]}</span>` : ""}</p>
        <p class="list-item__meta">
          <span>${ic("clock")}${relativeDay(a.date)}${a.time ? `, ${formatTime(a.time)}` : ""}</span>
          ${a.doctor ? html`<span class="meta-sep"></span><span>${a.doctor}${a.specialty ? ` (${a.specialty})` : ""}</span>` : ""}
          ${a.hospital ? html`<span class="meta-sep"></span><span>${ic("pin")}${a.hospital}${a.address ? `, ${a.address}` : ""}</span>` : ""}
        </p>
        ${a.notes ? html`<p class="list-item__meta">${a.notes}</p>` : ""}
      </div>
      <div class="list-item__side">
        ${overdue ? badge("Date passed", "danger") : badge(st.label, st.tone)}
        ${a.phone ? html`<a class="btn btn--ghost btn--icon btn--sm" href="tel:${a.phone.replace(/[^\d+]/g, "")}" aria-label="Call ${a.hospital || a.doctor || "clinic"}" title="Call ${a.phone}">${ic("phone", "icon--sm")}</a>` : ""}
      </div>
      <div class="list-item__actions">
        ${a.status === "upcoming" && !overdue ? iconButton("reminders", `Remind me about ${a.title}`, 'data-action="remind-appt"') : ""}
        ${a.status === "upcoming" ? iconButton("check", `Mark ${a.title} as done`, 'data-action="appt-done"') : ""}
        ${iconButton("edit", `Edit ${a.title}`, 'data-action="edit-appt"')}
        ${iconButton("trash", `Delete ${a.title}`, 'data-action="delete-appt"')}
      </div>
    </li>`;
  }

  function draw() {
    const state = store.getState();
    if (ui.member !== "all" && !memberById(state, ui.member)) ui.member = "all";
    const meds = state.medicines;
    const appts = state.appointments;
    const forMember = (list) => (ui.member === "all" ? list : list.filter((x) => x.memberId === ui.member));
    const activeMeds = meds.filter((m) => m.active);
    const refills = activeMeds.filter(needsRefill);
    const upcoming = upcomingAppointments(state, 3650);

    paint($("tabs"), tabs([
      { value: "medicines", label: "Medicines", icon: "medicine", count: activeMeds.length },
      { value: "appointments", label: "Appointments", icon: "calendar", count: upcoming.length },
    ], ui.tab, "Health sections"));
    $("panel").setAttribute("aria-labelledby", `tab-${ui.tab}`);
    $("panel").id = `panel-${ui.tab}`;
    paint($("add"), ui.tab === "medicines"
      ? html`<button type="button" class="btn btn--primary" data-action="add-med">${ic("plus")}Add medicine</button>`
      : html`<button type="button" class="btn btn--primary" data-action="add-appt">${ic("plus")}New appointment</button>`);
    paint($("member"), toolbarSelect("member", "Family member", [{ value: "all", label: "Everyone" }, ...state.members.map((m) => ({ value: m.id, label: m.name.split(" ")[0] }))], ui.member));

    const next = upcoming[0];
    paint($("stats"), html`
      ${statCard({ label: "Medicines being taken", value: activeMeds.length, iconName: "medicine", meta: `${new Set(activeMeds.map((m) => m.memberId)).size} family members` })}
      ${statCard({ label: "Need a refill", value: refills.length, iconName: "alert", tone: refills.length ? "brick" : "sage", meta: refills.length ? refills.map((m) => m.name).join(", ") : "Stock is fine" })}
      ${statCard({ label: "Next appointment", value: next ? relativeDay(next.date) : "None", iconName: "calendar", tone: "slate", meta: next ? `${next.title} · ${firstName(next.memberId)}${next.time ? ` · ${formatTime(next.time)}` : ""}` : "Nothing booked" })}`);

    if (ui.tab === "medicines") {
      paint($("chips"), filterChips([
        { value: "active", label: "Taking now", count: activeMeds.length },
        { value: "refill", label: "Need refill", count: refills.length },
        { value: "all", label: "All", count: meds.length },
      ], ui.medFilter, "med-filter"));
      let items = forMember(meds);
      if (ui.medFilter === "active") items = items.filter((m) => m.active);
      if (ui.medFilter === "refill") items = items.filter((m) => m.active && needsRefill(m));
      if (ui.q) items = items.filter((m) => matches(`${m.name} ${m.dosage} ${m.notes} ${firstName(m.memberId)}`, ui.q));
      items = sortBy(items, (m) => `${m.active ? 0 : 1}${needsRefill(m) ? 0 : 1}${m.name.toLowerCase()}`);
      if (!meds.length) {
        paint($("panel"), html`<div class="card">${emptyState({ icon: "medicine", title: "No medicines added", message: "Add regular medicines to track doses left and get a nudge before they run out.", action: { id: "add-med", label: "Add a medicine", icon: "plus" } })}</div>`);
      } else if (!items.length) {
        paint($("panel"), html`<div class="card">${emptyState({ icon: ui.medFilter === "refill" ? "check" : "search", title: ui.medFilter === "refill" && !ui.q ? "No refills needed" : "No matching medicines", action: { id: "reset", label: "Show all", variant: "btn--secondary" }, compact: true })}</div>`);
      } else {
        paint($("panel"), html`<h2 class="sr-only">Medicines</h2><div class="med-grid">${items.map(medicineCard)}</div>`);
      }
    } else {
      const past = appts.filter((a) => a.status !== "upcoming" || daysUntil(a.date) < 0);
      paint($("chips"), filterChips([
        { value: "upcoming", label: "Upcoming", count: upcoming.length },
        { value: "past", label: "Past & cancelled", count: past.length },
        { value: "all", label: "All", count: appts.length },
      ], ui.apptFilter, "appt-filter"));
      let items = forMember(appts);
      if (ui.apptFilter === "upcoming") items = items.filter((a) => a.status === "upcoming" && daysUntil(a.date) >= 0);
      if (ui.apptFilter === "past") items = items.filter((a) => a.status !== "upcoming" || daysUntil(a.date) < 0);
      if (ui.q) items = items.filter((a) => matches(`${a.title} ${a.doctor} ${a.specialty} ${a.hospital} ${a.notes} ${firstName(a.memberId)}`, ui.q));
      items = sortBy(items, (a) => toTimestamp(a.date, a.time), ui.apptFilter === "upcoming" ? "asc" : "desc");
      // Upcoming appointments whose date passed need a decision: show them first.
      const stale = appts.filter((a) => a.status === "upcoming" && daysUntil(a.date) < 0);
      if (!appts.length) {
        paint($("panel"), html`<div class="card">${emptyState({ icon: "calendar", title: "No appointments yet", message: "Add doctor and dentist visits so everyone knows what's coming up.", action: { id: "add-appt", label: "Add an appointment", icon: "plus" } })}</div>`);
      } else if (!items.length) {
        paint($("panel"), html`<div class="card">${emptyState({ icon: "search", title: ui.apptFilter === "upcoming" && !ui.q ? "No upcoming appointments" : "No matching appointments", action: ui.apptFilter === "upcoming" && !ui.q ? { id: "add-appt", label: "New appointment", icon: "plus" } : { id: "reset", label: "Show all", variant: "btn--secondary" }, compact: true })}</div>`);
      } else {
        paint($("panel"), html`
          ${stale.length && ui.apptFilter !== "upcoming" ? html`<div class="notice notice--warning" role="status">${ic("alert")}<div class="notice__body"><p>${stale.length} ${stale.length === 1 ? "appointment's date has" : "appointments' dates have"} passed. Mark ${stale.length === 1 ? "it" : "them"} as done or cancelled to keep records tidy.</p></div></div>` : ""}
          <div class="card card--list"><ul class="list" role="list">${items.map(apptRow)}</ul></div>`);
      }
    }
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);
  const selectTab = (tab) => { ui.tab = tab; ui.q = ""; el.querySelector("[data-search]").value = ""; setParams({ tab: tab === "medicines" ? "" : tab, focus: "" }); draw(); };

  const off = combine(
    delegate(el, "click", "[data-tab]", (e, t) => selectTab(t.dataset.tab)),
    bindTabKeys(el, selectTab),
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "change", "[data-control]", (e, t) => { ui[t.dataset.control] = t.value; draw(); }),
    delegate(el, "click", "[data-med-filter]", (e, t) => { ui.medFilter = t.dataset.medFilter; draw(); }),
    delegate(el, "click", "[data-appt-filter]", (e, t) => { ui.apptFilter = t.dataset.apptFilter; draw(); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const med = id ? store.find("medicines", id) : null;
      const appt = id ? store.find("appointments", id) : null;
      const memberDefault = ui.member !== "all" ? { memberId: ui.member } : {};
      switch (t.dataset.action) {
        case "add-med": openMedicineForm(null, memberDefault); break;
        case "add-appt": openAppointmentForm(null, memberDefault); break;
        case "edit-med": if (med) openMedicineForm(med); break;
        case "edit-appt": if (appt) openAppointmentForm(appt); break;
        case "delete-med": if (med) deleteWithUndo({ collection: "medicines", record: med, label: med.name, noun: "Medicine", icon: "medicine" }); break;
        case "delete-appt": if (appt) deleteWithUndo({ collection: "appointments", record: appt, label: appt.title, noun: "Appointment", icon: "medicine" }); break;
        case "dose": if (med && med.stock > 0) {
          const next = store.update("medicines", med.id, { stock: med.stock - 1 });
          if (needsRefill(next) && !needsRefill(med)) toast.warning(`${med.name} is running low: ${next.stock} left. Time to arrange a refill.`, { title: "Refill soon", action: { label: "Add to list", onClick: () => addToShoppingList("medicines", store.find("medicines", med.id) ?? med) } });
          else toast({ tone: "success", message: `${med.name} dose recorded · ${next.stock} left.`, action: { label: "Undo", onClick: () => store.update("medicines", med.id, { stock: med.stock }) } });
        } break;
        case "restock": if (med) openRestock(med); break;
        case "shop": if (med) addToShoppingList("medicines", med); break;
        case "remind-appt": if (appt) remindAbout("appointments", appt); break;
        case "resume": if (med) store.update("medicines", med.id, { active: true }); break;
        case "appt-done": if (appt) {
          store.update("appointments", appt.id, { status: "completed" }, { activity: `${firstName(appt.memberId)}'s ${appt.title} is done`, icon: "medicine" });
          toast({ tone: "success", message: `${appt.title} marked as done.`, action: { label: "Undo", onClick: () => store.update("appointments", appt.id, { status: "upcoming" }) } });
        } break;
        case "reset": ui.q = ""; ui.member = "all"; ui.medFilter = "all"; ui.apptFilter = "all"; el.querySelector("[data-search]").value = ""; draw(); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "medicines", "appointments", "members", "groceries")) draw(); }),
  );

  draw();
  focusRecord(el, params.focus);
  // Arriving from "Update stock" after a refill was bought on the shopping list.
  if (params.restock && params.focus) {
    const med = store.find("medicines", params.focus);
    setParams({ restock: "" }); // so a reload doesn't reopen the dialog
    if (med) openRestock(med);
  }
  return off;
}
