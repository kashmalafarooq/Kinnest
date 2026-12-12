/**
 * Chores & tasks: who does what, by when.
 */

import { html, render as paint, cx, debounce, matches, sortBy } from "../core/utils.js";
import { todayISO, relativeDay, daysUntil, formatDateShort, relativePhrase, nextRepeatFrom, dayOfMonth } from "../core/format.js";
import * as store from "../core/store.js";
import { isOverdue, taskStats, membersByIds } from "../core/selectors.js";
import { setParams } from "../core/router.js";
import { formModal } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, statCard, filterChips, searchInput, avatar, avatarStack, memberOptions, focusRecord, badge, ic } from "../ui/components.js";
import { delegate, combine, actorName, deleteWithUndo, toolbarSelect, iconButton, resultCount, REPEAT_OPTIONS, repeatLabel } from "../ui/kit.js";

const PRIORITY = { high: { label: "High", tone: "danger", rank: 0 }, medium: { label: "Medium", tone: "warning", rank: 1 }, low: { label: "Low", tone: "", rank: 2 } };

export function openTaskForm(record = null, defaults = {}) {
  formModal({
    title: record ? "Edit task" : "New chore or task",
    submitLabel: record ? "Save changes" : "Add",
    values: record ?? { type: "chore", priority: "medium", dueDate: todayISO(), repeat: "none", memberIds: [], ...defaults },
    fields: [
      { name: "title", label: "What needs doing?", required: true, maxLength: 100, placeholder: "e.g. Take out the recycling", autofocus: true, span: "full" },
      { name: "type", label: "Kind", type: "segmented", options: [{ value: "chore", label: "Chore" }, { value: "task", label: "One-off task" }] },
      { name: "priority", label: "Priority", type: "segmented", options: [{ value: "low", label: "Low", color: "sage" }, { value: "medium", label: "Medium", color: "ochre" }, { value: "high", label: "High", color: "brick" }] },
      { name: "dueDate", label: "Due", type: "date" },
      { name: "repeat", label: "Repeats", type: "select", options: REPEAT_OPTIONS, validate: (v, all) => (v !== "none" && !all.dueDate ? "Set a due date so Kinnest knows when to repeat it." : "") },
      { name: "memberIds", label: "Assigned to", type: "members", options: memberOptions(store.all("members")) },
      { name: "description", label: "Details", type: "textarea", rows: 2, maxLength: 400 },
    ],
    onSubmit: (v) => {
      // The day the user picked anchors monthly repeats (31st stays the 31st).
      if (!record || record.dueDate !== v.dueDate) v.repeatDay = dayOfMonth(v.dueDate);
      if (record) {
        store.update("tasks", record.id, v);
        toast.success("Task updated.");
      } else {
        const people = membersByIds(store.getState(), v.memberIds).map((m) => m.name.split(" ")[0]);
        store.add("tasks", v, { activity: `${actorName()} added “${v.title}”${people.length ? ` for ${people.join(" & ")}` : ""}`, icon: "chores" });
        toast.success(`${v.title}${v.dueDate ? ` · due ${relativePhrase(v.dueDate)}` : ""}`, { title: "Added" });
      }
    },
  });
}

/** Complete / reopen a task. Repeating tasks schedule their next occurrence. */
export function toggleTask(task, completed = !task.completed) {
  const people = membersByIds(store.getState(), task.memberIds).map((m) => m.name.split(" ")[0]);
  const who = people.length ? people.join(" & ") : actorName();
  let next = null;
  store.batch(() => {
    store.update("tasks", task.id, { completed, completedAt: completed ? Date.now() : null },
      completed ? { activity: `${who} finished “${task.title}”`, icon: "chores" } : {});
    if (completed && task.repeat !== "none" && task.dueDate) {
      // Next occurrence is based on the due date, but never lands in the past.
      const anchor = task.repeatDay || dayOfMonth(task.dueDate);
      const due = nextRepeatFrom(task.dueDate, task.repeat, anchor);
      const exists = store.all("tasks").some((t) => !t.completed && t.title === task.title && t.dueDate === due);
      if (!exists) {
        const { id, createdAt, updatedAt, completed: _c, completedAt: _a, ...rest } = task;
        if (due) next = store.add("tasks", { ...rest, dueDate: due, repeatDay: anchor, completed: false, completedAt: null });
      }
    }
  });
  if (completed) {
    toast({
      tone: "success",
      title: "Nice work!",
      message: next ? `“${task.title}” is done. The next one is due ${formatDateShort(next.dueDate)}.` : `“${task.title}” is done.`,
      action: { label: "Undo", onClick: () => store.batch(() => { store.update("tasks", task.id, { completed: false, completedAt: null }); if (next) store.remove("tasks", next.id); }) },
    });
  }
}

function dueLabel(t) {
  if (!t.dueDate) return html`<span>No due date</span>`;
  if (t.completed) return html`<span>Due ${relativePhrase(t.dueDate)}</span>`;
  const n = daysUntil(t.dueDate);
  if (n < 0) return html`<span class="text-danger">${ic("alert")}Overdue · ${relativePhrase(t.dueDate)}</span>`;
  if (n === 0) return html`<span class="text-warning">${ic("clock")}Due today</span>`;
  return html`<span>${ic("calendar")}Due ${relativePhrase(t.dueDate)}</span>`;
}

export function render({ el, params }) {
  const ui = {
    q: "",
    filter: ["all", "open", "overdue", "done"].includes(params.filter) ? params.filter : "open",
    type: "all",
    member: params.member || "all",
    sort: "due",
  };

  paint(el, html`
    ${pageHeader({
      title: "Chores & tasks",
      description: "Share the load: assign chores, set due dates and see who's on top of things.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("plus")}Add task</button>`,
    })}
    <section class="stats-grid" data-region="stats" aria-label="Task summary"></section>
    <section class="workload" data-region="workload" aria-label="Tasks per person"></section>
    <div class="toolbar">
      ${searchInput("Search tasks…")}
      <div data-region="chips"></div>
      <span class="toolbar__spacer"></span>
      ${toolbarSelect("type", "Kind", [{ value: "all", label: "Chores & tasks" }, { value: "chore", label: "Chores only" }, { value: "task", label: "Tasks only" }], ui.type)}
      ${toolbarSelect("sort", "Sort by", [{ value: "due", label: "Due date" }, { value: "priority", label: "Priority" }, { value: "recent", label: "Recently added" }], ui.sort)}
    </div>
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  function filtered() {
    let items = store.all("tasks");
    if (ui.filter === "open") items = items.filter((t) => !t.completed);
    if (ui.filter === "overdue") items = items.filter(isOverdue);
    if (ui.filter === "done") items = items.filter((t) => t.completed);
    if (ui.type !== "all") items = items.filter((t) => t.type === ui.type);
    if (ui.member === "none") items = items.filter((t) => !t.memberIds.length);
    else if (ui.member !== "all") items = items.filter((t) => t.memberIds.includes(ui.member));
    if (ui.q) items = items.filter((t) => matches(`${t.title} ${t.description}`, ui.q));
    if (ui.sort === "priority") return sortBy(items, (t) => `${t.completed ? 1 : 0}${PRIORITY[t.priority]?.rank ?? 1}${t.dueDate || "9999"}`);
    if (ui.sort === "recent") return sortBy(items, (t) => t.createdAt, "desc");
    if (ui.filter === "done") return sortBy(items, (t) => t.completedAt ?? 0, "desc");
    return sortBy(items, (t) => `${t.completed ? 1 : 0}${t.dueDate || "9999-99-99"}${PRIORITY[t.priority]?.rank ?? 1}`);
  }

  function row(t) {
    const people = membersByIds(store.getState(), t.memberIds);
    const p = PRIORITY[t.priority] ?? PRIORITY.medium;
    return html`<li class="${cx("list-item", t.completed && "is-done", isOverdue(t) && "is-overdue")}" data-id="${t.id}">
      <label class="checkbox list-item__check"><input type="checkbox" data-action="toggle" ${t.completed ? html`checked` : ""} aria-label="${t.completed ? "Mark as not done" : "Mark as done"}: ${t.title}"></label>
      <div class="list-item__main">
        <p class="list-item__title">${t.title}</p>
        <p class="list-item__meta">
          ${dueLabel(t)}
          <span class="meta-sep"></span><span>${t.type === "chore" ? "Chore" : "Task"}</span>
          ${t.repeat !== "none" ? html`<span class="meta-sep"></span><span>${ic("repeat")}${repeatLabel(t.repeat)}</span>` : ""}
          ${t.description ? html`<span class="meta-sep"></span><span>${t.description}</span>` : ""}
        </p>
      </div>
      <div class="list-item__side">
        ${!t.completed && t.priority !== "low" ? badge(p.label, p.tone, true) : ""}
        ${people.length ? avatarStack(people, 3, "sm") : html`<span class="text-xs text-subtle">Unassigned</span>`}
      </div>
      <div class="list-item__actions">
        ${iconButton("edit", `Edit ${t.title}`, 'data-action="edit"')}
        ${iconButton("trash", `Delete ${t.title}`, 'data-action="delete"')}
      </div>
    </li>`;
  }

  function draw() {
    const state = store.getState();
    const s = taskStats(state);
    const weekAgo = Date.now() - 7 * 86400000;
    const doneWeek = state.tasks.filter((t) => t.completed && (t.completedAt ?? 0) >= weekAgo).length;
    paint($("stats"), html`
      ${statCard({ label: "Still to do", value: s.pending, iconName: "chores", meta: s.dueToday ? `${s.dueToday} due today` : "Nothing due today" })}
      ${statCard({ label: "Overdue", value: s.overdue, iconName: "alert", tone: s.overdue ? "brick" : "sage", meta: s.overdue ? "Needs attention" : "All caught up" })}
      ${statCard({ label: "Done this week", value: doneWeek, iconName: "check", tone: "sage", progress: s.progress, progressTone: "success", meta: `${Math.round(s.progress * 100)}% of all tasks complete` })}`);

    // Workload per person (open tasks); click to filter.
    if (ui.member !== "all" && ui.member !== "none" && !state.members.some((m) => m.id === ui.member)) ui.member = "all";
    const open = state.tasks.filter((t) => !t.completed);
    paint($("workload"), state.members.length ? html`
      <button type="button" class="${cx("workload__person", ui.member === "all" && "is-active")}" data-member="all" aria-pressed="${String(ui.member === "all")}">
        <span class="avatar avatar--sm avatar--more">${ic("members", "icon--sm")}</span><span><strong>Everyone</strong><small>${open.length} open</small></span>
      </button>
      ${state.members.map((m) => {
        const mine = open.filter((t) => t.memberIds.includes(m.id));
        const late = mine.filter(isOverdue).length;
        return html`<button type="button" class="${cx("workload__person", ui.member === m.id && "is-active")}" data-member="${m.id}" aria-pressed="${String(ui.member === m.id)}">
          ${avatar(m, "sm")}<span><strong>${m.name.split(" ")[0]}</strong><small class="${late ? "text-danger" : ""}">${mine.length} open${late ? ` · ${late} late` : ""}</small></span>
        </button>`;
      })}` : "");

    paint($("chips"), filterChips([
      { value: "open", label: "To do", count: s.pending },
      { value: "overdue", label: "Overdue", count: s.overdue },
      { value: "done", label: "Done", count: s.done },
      { value: "all", label: "All", count: s.total },
    ], ui.filter));

    const items = filtered();
    if (!state.tasks.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "chores", title: "No chores or tasks yet", message: "Add the jobs that keep the house running and share them out.", action: { id: "add", label: "Add the first task", icon: "plus" } })}</div>`);
      return;
    }
    if (!items.length) {
      const allDone = ui.filter === "open" && !ui.q && ui.type === "all" && ui.member === "all";
      paint($("list"), html`<div class="card">${emptyState({
        icon: allDone || ui.filter === "overdue" ? "check" : "search",
        title: allDone ? "Everything's done!" : ui.filter === "overdue" && !ui.q ? "Nothing is overdue" : "No matching tasks",
        message: allDone ? "Enjoy the free time, or add something new." : "Try a different filter or person.",
        action: allDone ? { id: "add", label: "Add a task", icon: "plus" } : { id: "reset", label: "Show all tasks", variant: "btn--secondary" },
        compact: true,
      })}</div>`);
      return;
    }
    paint($("list"), html`${resultCount(items.length, state.tasks.length, "tasks")}<div class="card card--list"><ul class="list" role="list">${items.map(row)}</ul></div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "change", "[data-control]", (e, t) => { ui[t.dataset.control] = t.value; draw(); }),
    delegate(el, "click", "[data-filter]", (e, t) => { ui.filter = t.dataset.filter; setParams({ filter: ui.filter === "open" ? "" : ui.filter }); draw(); }),
    delegate(el, "click", "[data-member]", (e, t) => { ui.member = ui.member === t.dataset.member ? "all" : t.dataset.member; setParams({ member: ui.member === "all" ? "" : ui.member }); draw(); }),
    delegate(el, "change", '[data-action="toggle"]', (e, t) => {
      const task = store.find("tasks", t.closest("[data-id]").dataset.id);
      if (task) toggleTask(task, t.checked);
    }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const rec = id ? store.find("tasks", id) : null;
      switch (t.dataset.action) {
        case "add": openTaskForm(null, ui.member !== "all" && ui.member !== "none" ? { memberIds: [ui.member] } : {}); break;
        case "edit": if (rec) openTaskForm(rec); break;
        case "delete": if (rec) deleteWithUndo({ collection: "tasks", record: rec, label: rec.title, noun: "Task", icon: "chores", skipConfirm: true }); break;
        case "reset": ui.q = ""; ui.filter = "all"; ui.type = "all"; ui.member = "all"; el.querySelector("[data-search]").value = ""; el.querySelector('[data-control="type"]').value = "all"; setParams({ filter: "all", member: "" }); draw(); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "tasks", "members")) draw(); }),
  );

  // Arriving from search / notifications: make sure the record is visible.
  if (params.focus) {
    const rec = store.find("tasks", params.focus);
    if (rec) ui.filter = rec.completed ? "done" : ui.filter === "done" ? "open" : ui.filter;
  }
  draw();
  focusRecord(el, params.focus);
  return off;
}
