/**
 * Settings: profile, family, preferences, notifications, data, and (when
 * accounts are on) family members' access and your account.
 */

import { html, render as paint, formatBytes } from "../core/utils.js";
import { CURRENCIES, DATE_FORMATS, money, formatDate, formatTime, todayISO } from "../core/format.js";
import * as store from "../core/store.js";
import { setParams } from "../core/router.js";
import { renderFields, readValues, validateValues, showErrors } from "../ui/form.js";
import { confirmDialog } from "../ui/confirm.js";
import { toast } from "../ui/toast.js";
import { pageHeader, ic } from "../ui/components.js";
import { delegate, combine, tabs, bindTabKeys } from "../ui/kit.js";
import { exportBackup, readBackup } from "../core/backup.js";
import { clearFiles, estimateStorage } from "../core/files.js";
import { browserAlertStatus, enableBrowserAlerts, disableBrowserAlerts, sendTestAlert } from "../core/reminder-scheduler.js";
import { session, isCloud, isAdmin, accountsAvailable } from "../core/backend.js";
import { mountAccountPanel } from "../account/family-ui.js";
import { linkMyProfile } from "../account/account.js";

const ALL_TABS = [
  { value: "profile", label: "Profile & family", icon: "user" },
  { value: "account", label: "Family & account", icon: "members" },
  { value: "preferences", label: "Preferences", icon: "settings" },
  { value: "notifications", label: "Notifications", icon: "bell" },
  { value: "data", label: "Data & storage", icon: "download" },
];
const visibleTabs = () => ALL_TABS.filter((t) => t.value !== "account" || accountsAvailable());

const NOTIFICATION_TYPES = [
  { key: "tasks", label: "Chores & tasks", hint: "Due today and overdue" },
  { key: "reminders", label: "Reminders", hint: "When a reminder is due (also controls alerts)" },
  { key: "appointments", label: "Appointments", hint: "Within the next 2 days" },
  { key: "refills", label: "Medicine refills", hint: "When stock is low or a refill date is near" },
  { key: "lowStock", label: "Low household stock", hint: "Items at or below their warning level" },
  { key: "budget", label: "Budget", hint: "At 80% and when spending goes over" },
  { key: "dates", label: "Important dates", hint: "Birthdays and occasions in the next 3 days" },
];

const profileFields = () => [
  { name: "name", label: "Your name", required: true, maxLength: 60, autocomplete: "name", hint: isCloud() ? "Shown to your family." : "" },
  isCloud()
    ? { name: "email", label: "Email", type: "email", disabled: true, hint: "The email you sign in with." }
    : { name: "email", label: "Email", type: "email", maxLength: 80, autocomplete: "email", hint: "Only stored in this browser." },
  { name: "memberId", label: "Which family member are you?", type: "select", placeholder: "Not linked", options: store.all("members").map((m) => ({ value: m.id, label: m.name })), hint: "Used for “added by”, new posts and your avatar." },
  { name: "familyName", label: "Family name", required: true, maxLength: 60, placeholder: "e.g. The Rahman Family", hint: isCloud() ? "Changes it for everyone in the family." : "" },
];

const preferenceFields = () => [
  { name: "currency", label: "Currency", type: "select", options: CURRENCIES.map((c) => ({ value: c.code, label: c.label })) },
  { name: "monthlyBudget", label: "Monthly budget", type: "money", min: 0, required: true, hint: "0 turns budget tracking off." },
  { name: "dateFormat", label: "Date format", type: "select", options: DATE_FORMATS },
  { name: "timeFormat", label: "Clock", type: "segmented", options: [{ value: "12h", label: "12-hour" }, { value: "24h", label: "24-hour" }] },
  { name: "weekStartsOn", label: "Week starts on", type: "segmented", options: [{ value: "1", label: "Monday" }, { value: "0", label: "Sunday" }] },
  { name: "theme", label: "Appearance", type: "segmented", options: [{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }, { value: "system", label: "Match device" }] },
];

export function render({ el, params }) {
  const ui = { tab: visibleTabs().some((t) => t.value === params.tab) ? params.tab : "profile" };
  let accountCleanup = null;

  paint(el, html`
    ${pageHeader({ title: "Settings", description: "Make Kinnest fit your family." })}
    <div data-region="tabs"></div>
    <div role="tabpanel" data-region="panel"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  /* ---------------------------------------------------------------- Panels */

  function profilePanel() {
    const s = store.getSettings();
    return html`<form class="card settings-card" data-form="profile" novalidate>
      <header class="card__header"><div><h2 class="card__title">Profile & family</h2><p class="card__subtitle">How you and your family appear across Kinnest.</p></div></header>
      ${renderFields(profileFields(), { ...s.profile, familyName: s.familyName }, "set-profile")}
      <div class="settings-card__actions"><button type="submit" class="btn btn--primary">Save profile</button></div>
    </form>`;
  }

  function preferencesPanel() {
    const s = store.getSettings();
    return html`<form class="card settings-card" data-form="preferences" novalidate>
      <header class="card__header"><div><h2 class="card__title">Preferences</h2><p class="card__subtitle">Currency, dates and appearance. Changes apply everywhere straight away.</p></div></header>
      ${renderFields(preferenceFields(), { ...s, weekStartsOn: String(s.weekStartsOn) }, "set-pref")}
      <p class="settings-preview" data-region="preview"></p>
      <div class="settings-card__actions"><button type="submit" class="btn btn--primary">Save preferences</button></div>
    </form>`;
  }

  function notificationsPanel() {
    const s = store.getSettings();
    const status = browserAlertStatus();
    const statusText = {
      on: "On. Kinnest shows a system notification when a reminder is due.",
      off: "Off. Your browser allows them, but they're turned off here.",
      prompt: "Off. Your browser will ask for permission when you turn them on.",
      denied: "Blocked by your browser. Allow notifications for this site in the browser's site settings, then reload.",
      unsupported: "This browser doesn't support system notifications.",
    }[status];
    return html`
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Browser alerts</h2><p class="card__subtitle">${statusText}</p></div>
          <div class="settings-card__inline">
            ${status === "on" ? html`<button type="button" class="btn btn--secondary btn--sm" data-action="test-alert">Send a test</button><button type="button" class="btn btn--ghost btn--sm" data-action="alerts-off">Turn off</button>` : ""}
            ${status === "off" || status === "prompt" ? html`<button type="button" class="btn btn--primary btn--sm" data-action="alerts-on">${ic("bell", "icon--sm")}Turn on</button>` : ""}
          </div>
        </header>
        <p class="text-sm text-muted">Alerts only work while Kinnest is open in a browser tab (it can be in the background). Kinnest has no server, so it can't send alerts when every tab is closed, and it doesn't send email or text messages.</p>
      </section>
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Notification centre</h2><p class="card__subtitle">Choose what appears under the bell in the top bar.</p></div></header>
        <ul class="toggle-list" role="list">
          ${NOTIFICATION_TYPES.map((t) => html`<li class="toggle-list__item">
            <div><p class="toggle-list__label" id="nt-${t.key}">${t.label}</p><p class="toggle-list__hint">${t.hint}</p></div>
            <label class="switch"><input type="checkbox" data-notify="${t.key}" aria-labelledby="nt-${t.key}" ${s.notifications[t.key] ? html`checked` : ""}><span class="sr-only">${t.label}</span></label>
          </li>`)}
        </ul>
        <div class="settings-card__actions settings-card__actions--start">
          <button type="button" class="btn btn--ghost btn--sm" data-action="restore-dismissed" ${s.dismissedNotifications.length ? "" : html`disabled`}>Show dismissed notifications again${s.dismissedNotifications.length ? ` (${s.dismissedNotifications.length})` : ""}</button>
        </div>
      </section>`;
  }

  function dataPanel() {
    return isCloud() ? cloudDataPanel() : localDataPanel();
  }

  function cloudDataPanel() {
    const state = store.getState();
    const counts = store.COLLECTIONS.filter((c) => c !== "activity").reduce((t, c) => t + state[c].length, 0);
    const admin = isAdmin();
    return html`
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Where your data lives</h2><p class="card__subtitle">${session.family.name}'s records are kept in your family's private cloud space and shared with everyone who has access.</p></div></header>
        <dl class="storage-facts">
          <div><dt>Family records</dt><dd>${counts} records · a copy is kept on this device so Kinnest opens instantly and works offline</dd></div>
          <div><dt>Document files</dt><dd data-region="idb-usage">Checking…</dd></div>
          <div><dt>Status</dt><dd>${{ synced: "Synced with your family", syncing: "Saving changes…", offline: "Offline: changes are saved here and sent when you reconnect", error: "Some changes haven't been sent yet. Kinnest keeps trying.", idle: "Connecting…" }[session.sync]}</dd></div>
        </dl>
        <ul class="plain-list text-sm text-muted">
          <li>Only people in ${session.family.name} can read its records and files. Manage who has access under <a href="#/settings?tab=account">Family & account</a>.</li>
          <li>Signing out removes the copy on this device; the records stay in your account.</li>
          <li>Backups include all records and settings but <strong>not document files</strong>.</li>
        </ul>
      </section>
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Backup & restore</h2><p class="card__subtitle">Keep your own copy of the family's data, or bring in a backup.</p></div></header>
        <div class="settings-actions">
          <div class="settings-action">
            <div><p class="settings-action__title">Export a backup</p><p class="settings-action__text">Downloads a .json file with every record and setting.</p></div>
            <button type="button" class="btn btn--secondary" data-action="export">${ic("download")}Export</button>
          </div>
          ${admin ? html`<div class="settings-action">
            <div><p class="settings-action__title">Import a backup</p><p class="settings-action__text">Replaces all of ${session.family.name}'s records, for everyone, with the backup's contents.</p></div>
            <label class="btn btn--secondary">${ic("upload")}Import…<input type="file" class="sr-only" accept=".json,application/json" data-import></label>
          </div>` : ""}
        </div>
      </section>
      ${admin ? html`<section class="card settings-card settings-card--danger">
        <header class="card__header"><div><h2 class="card__title">Start over</h2><p class="card__subtitle">Admins only. Affects everyone in the family.</p></div></header>
        <div class="settings-actions">
          <div class="settings-action">
            <div><p class="settings-action__title">Clear all family records</p><p class="settings-action__text">Deletes every record and document file in ${session.family.name}, on every device. People keep their access.</p></div>
            <button type="button" class="btn btn--danger" data-action="clear">${ic("trash")}Clear records</button>
          </div>
        </div>
      </section>` : ""}`;
  }

  function localDataPanel() {
    const state = store.getState();
    const counts = store.COLLECTIONS.filter((c) => c !== "activity").reduce((t, c) => t + state[c].length, 0);
    return html`
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Where your data lives</h2><p class="card__subtitle">Kinnest is a private, local-first app. Nothing is sent to a server.</p></div></header>
        <dl class="storage-facts">
          <div><dt>Family records</dt><dd>${counts} records · <span data-region="ls-usage">${formatBytes(store.storageUsage())}</span> of about 5 MB browser storage</dd></div>
          <div><dt>Document files</dt><dd data-region="idb-usage">Checking…</dd></div>
          <div><dt>Status</dt><dd>${store.isStorageAvailable() ? "Saving automatically in this browser" : html`<span class="text-danger">Storage is unavailable (private browsing?). Changes will be lost when you close the tab.</span>`}</dd></div>
        </dl>
        <ul class="plain-list text-sm text-muted">
          <li>Data stays in <strong>this browser on this device</strong>. Other devices and family members' phones don't see it${accountsAvailable() ? html`. <a href="#/settings?tab=account">Create a free account</a> to share it with your family` : ", and there's no account or sync"}.</li>
          <li>Clearing this site's data in your browser deletes everything. Export a backup regularly.</li>
          <li>Backups include all records and settings but <strong>not document files</strong>, which stay in the browser's file storage.</li>
        </ul>
      </section>
      <section class="card settings-card">
        <header class="card__header"><div><h2 class="card__title">Backup & restore</h2><p class="card__subtitle">Save a copy of your family data, or move it to another browser.</p></div></header>
        <div class="settings-actions">
          <div class="settings-action">
            <div><p class="settings-action__title">Export a backup</p><p class="settings-action__text">Downloads a .json file with every record and setting.</p></div>
            <button type="button" class="btn btn--secondary" data-action="export">${ic("download")}Export</button>
          </div>
          <div class="settings-action">
            <div><p class="settings-action__title">Import a backup</p><p class="settings-action__text">Replaces all current data with the backup's contents.</p></div>
            <label class="btn btn--secondary">${ic("upload")}Import…<input type="file" class="sr-only" accept=".json,application/json" data-import></label>
          </div>
        </div>
      </section>
      <section class="card settings-card settings-card--danger">
        <header class="card__header"><div><h2 class="card__title">Start over</h2><p class="card__subtitle">${state.meta.demo ? "You're looking at the demo family. Clear it to start with your own." : "Reset or reload the sample family."}</p></div></header>
        <div class="settings-actions">
          <div class="settings-action">
            <div><p class="settings-action__title">Clear all data</p><p class="settings-action__text">Deletes every record and stored document file. Your preferences are kept.</p></div>
            <button type="button" class="btn btn--danger" data-action="clear">${ic("trash")}Clear data</button>
          </div>
          <div class="settings-action">
            <div><p class="settings-action__title">Load the demo family</p><p class="settings-action__text">Replaces current data with the sample Rahman family, handy for trying features.</p></div>
            <button type="button" class="btn btn--secondary" data-action="demo">${ic("sparkle")}Load demo</button>
          </div>
        </div>
      </section>`;
  }

  /* ------------------------------------------------------------ Drawing */

  function updatePreview() {
    const form = el.querySelector('[data-form="preferences"]');
    const out = $("preview");
    if (!form || !out) return;
    const v = readValues(form, preferenceFields());
    const fmt = new Intl.NumberFormat(undefined, { style: "currency", currency: v.currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 });
    const sample = DATE_FORMATS.find((d) => d.value === v.dateFormat)?.label ?? "";
    const [h, m] = ["14", "30"];
    out.textContent = `Preview: ${fmt.format(48250)} · ${sample} · ${v.timeFormat === "24h" ? `${h}:${m}` : "2:30 PM"} · weeks start on ${v.weekStartsOn === "0" ? "Sunday" : "Monday"}`;
  }

  function draw() {
    accountCleanup?.();
    accountCleanup = null;
    paint($("tabs"), tabs(visibleTabs(), ui.tab, "Settings sections"));
    const panel = $("panel");
    panel.id = `panel-${ui.tab}`;
    panel.setAttribute("aria-labelledby", `tab-${ui.tab}`);
    if (ui.tab === "account") {
      paint(panel, html`<div class="stack settings-panel" data-region="account"></div>`);
      accountCleanup = mountAccountPanel(panel.firstElementChild);
      return;
    }
    paint(panel, html`<div class="stack settings-panel">${{ profile: profilePanel, preferences: preferencesPanel, notifications: notificationsPanel, data: dataPanel }[ui.tab]()}</div>`);
    if (ui.tab === "preferences") updatePreview();
    if (ui.tab === "data") {
      estimateStorage().then((est) => {
        const target = el.querySelector('[data-region="idb-usage"]');
        if (!target) return;
        const files = store.all("documents").filter((d) => d.hasFile);
        const size = files.reduce((t, d) => t + d.fileSize, 0);
        target.textContent = `${files.length} ${files.length === 1 ? "file" : "files"} · ${formatBytes(size)}${est?.quota ? ` · the browser allows this site up to about ${formatBytes(est.quota)}` : ""}`;
      });
    }
  }

  const selectTab = (tab) => { ui.tab = tab; setParams({ tab: tab === "profile" ? "" : tab }); draw(); };

  /* ------------------------------------------------------------ Actions */

  async function onSubmit(e) {
    const form = e.target.closest("form[data-form]");
    if (!form) return;
    e.preventDefault();
    if (form.dataset.form === "profile") {
      const fields = profileFields();
      const v = readValues(form, fields);
      if (!showErrors(form, validateValues(fields, v))) return;
      if (isCloud()) {
        const s = store.getSettings();
        if (v.familyName !== s.familyName) store.updateSettings({ familyName: v.familyName });
        try {
          if (v.name !== s.profile.name || v.memberId !== s.profile.memberId) await linkMyProfile(v.memberId, v.name);
          toast.success("Profile saved.");
        } catch (err) {
          toast.error(err.message, { title: "Profile not saved" });
        }
        return;
      }
      store.updateSettings({ profile: { name: v.name, email: v.email, memberId: v.memberId }, familyName: v.familyName });
      toast.success("Profile saved.");
    } else {
      const fields = preferenceFields();
      const v = readValues(form, fields);
      if (!showErrors(form, validateValues(fields, v))) return;
      store.updateSettings({ ...v, weekStartsOn: Number(v.weekStartsOn) });
      toast.success(`Preferences saved. Amounts now show as ${money(1500)}; dates as ${formatDate(todayISO())}, ${formatTime("14:30")}.`);
    }
  }

  async function onImport(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    // Check the file first, so an invalid file never reaches the "replace everything" question.
    let backup;
    try {
      backup = await readBackup(file);
    } catch (err) {
      toast.error(err.message, { title: "Can't import this file" });
      return;
    }
    const total = Object.entries(backup.counts).filter(([c]) => c !== "activity").reduce((t, [, n]) => t + n, 0);
    const ok = await confirmDialog({
      title: "Replace all data with this backup?",
      message: `“${file.name}” contains ${total} ${total === 1 ? "record" : "records"}. Everything currently in Kinnest will be replaced by it. Export a backup first if you might need the current data.`,
      confirmLabel: "Import and replace",
    });
    if (!ok) return;
    try {
      store.importData(backup.payload);
      store.recordActivity("Restored family data from a backup", "upload");
      toast.success(`${total} records restored from ${file.name}.`, { title: "Backup imported" });
    } catch (err) {
      toast.error(err.message, { title: "Import failed" });
    }
  }

  async function clearAll() {
    if (isCloud()) {
      const ok = await confirmDialog({
        title: `Clear all of ${session.family.name}'s records?`,
        message: "This permanently deletes every record and document file in the family, for everyone, on every device. Preferences and people's access are kept. This can't be undone, so export a backup first if you need one.",
        confirmLabel: "Delete everything",
      });
      if (!ok) return;
      store.clearAllRecords();
      try { await clearFiles(); } catch { /* files may already be gone */ }
      toast.success("All family records were cleared.", { title: "Fresh start" });
      return;
    }
    const ok = await confirmDialog({
      title: "Clear all family data?",
      message: "This permanently deletes every record and stored document file in this browser. Preferences are kept. This can't be undone, so export a backup first if you need one.",
      confirmLabel: "Delete everything",
    });
    if (!ok) return;
    store.clearAllRecords();
    try { await clearFiles(); } catch { /* files may already be gone */ }
    toast.success("All family data was cleared. Start by adding your family members.", { title: "Fresh start" });
  }

  async function loadDemo() {
    const ok = await confirmDialog({
      title: "Load the demo family?",
      message: "Your current records will be replaced by the sample Rahman family. Document files you uploaded stay in browser storage but won't be linked to any document.",
      confirmLabel: "Load demo data",
      tone: "primary",
      iconName: "sparkle",
    });
    if (!ok) return;
    store.loadDemoData();
    try { await clearFiles(); } catch { /* ignore */ }
    toast.success("The Rahman family is back.", { title: "Demo loaded" });
  }

  const off = combine(
    delegate(el, "click", "[data-tab]", (e, t) => selectTab(t.dataset.tab)),
    bindTabKeys(el, selectTab),
    delegate(el, "submit", "form[data-form]", onSubmit),
    delegate(el, "input", '[data-form="preferences"]', () => updatePreview()),
    delegate(el, "change", '[data-form="preferences"]', () => updatePreview()),
    delegate(el, "change", "[data-notify]", (e, t) => {
      store.updateSettings({ notifications: { [t.dataset.notify]: t.checked } });
      toast.info(`${NOTIFICATION_TYPES.find((n) => n.key === t.dataset.notify).label} notifications ${t.checked ? "on" : "off"}.`);
    }),
    delegate(el, "change", "[data-import]", (e, t) => onImport(t)),
    delegate(el, "click", "[data-action]", async (e, t) => {
      switch (t.dataset.action) {
        case "export": exportBackup(); break;
        case "clear": clearAll(); break;
        case "demo": loadDemo(); break;
        case "alerts-on": {
          const status = await enableBrowserAlerts();
          if (status === "on") toast.success("Browser alerts are on.");
          else if (status === "denied") toast.warning("Notifications were blocked by the browser.");
          draw();
          break;
        }
        case "alerts-off": disableBrowserAlerts(); draw(); break;
        case "test-alert": sendTestAlert(); break;
        case "restore-dismissed": store.updateSettings({ dismissedNotifications: [] }); toast.success("Dismissed notifications are back in the notification centre."); draw(); break;
      }
    }),
    // Redraw only when data changes elsewhere (e.g. another tab); keep in-progress form edits otherwise.
    () => accountCleanup?.(),
    store.subscribe((ev) => {
      if (ui.tab === "account") return; // the account panel redraws itself
      if (ev.remote && ui.tab === "profile") return; // keep in-progress edits when family members change things
      if (ev.type === "replace" || ev.type === "sync") draw();
      else if (ui.tab === "data" && ev.type !== "settings") draw();
      else if (ui.tab === "notifications" && ev.type === "settings") draw();
    }),
  );

  draw();
  return off;
}
