/**
 * Family updates: a noticeboard for announcements, plus recent activity.
 */

import { html, render as paint, cx, sortBy } from "../core/utils.js";
import { timeAgo } from "../core/format.js";
import * as store from "../core/store.js";
import { memberById, sortedUpdates } from "../core/selectors.js";
import { formModal, renderFields, readValues, validateValues, showErrors } from "../ui/form.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, filterChips, avatar, focusRecord, badge, ic, memberOptions } from "../ui/components.js";
import { delegate, combine, actorName, currentMemberId, deleteWithUndo, iconButton } from "../ui/kit.js";
import { routeForCollection } from "../core/links.js";
import { href } from "../core/router.js";

const POST_FIELDS = () => [
  { name: "title", label: "Headline", required: true, maxLength: 100, placeholder: "What's the news?", span: "full" },
  { name: "body", label: "Details", type: "textarea", rows: 3, maxLength: 1200, placeholder: "Add the details everyone needs to know…" },
  { name: "authorId", label: "Posted by", type: "member", options: memberOptions(store.all("members")) },
  { name: "important", label: "Important", type: "switch", switchLabel: "Mark as important" },
];

export function openUpdateForm(record = null) {
  formModal({
    title: record ? "Edit update" : "Post an update",
    submitLabel: record ? "Save changes" : "Post",
    values: record ?? { authorId: currentMemberId() },
    fields: POST_FIELDS(),
    onSubmit: (v) => {
      if (record) {
        store.update("updates", record.id, v);
        toast.success("Update edited.");
      } else {
        postUpdate(v);
      }
    },
  });
}

function postUpdate(v) {
  const author = memberById(store.getState(), v.authorId)?.name.split(" ")[0] ?? actorName();
  store.add("updates", v, { activity: `${author} posted “${v.title}”`, icon: "updates" });
  toast.success("Everyone can see it on the noticeboard.", { title: "Posted" });
}

export function render({ el, params }) {
  const ui = { filter: ["all", "important", "pinned"].includes(params.filter) ? params.filter : "all" };

  paint(el, html`
    ${pageHeader({
      title: "Family updates",
      description: "The family noticeboard: announcements, news and things everyone should know.",
    })}
    <div class="page-columns">
      <div class="stack">
        <form class="card composer" data-region="composer" novalidate aria-label="Post an update"></form>
        <div class="toolbar toolbar--flush"><div data-region="chips"></div></div>
        <h2 class="sr-only">Posts</h2>
        <div class="stack" data-region="feed" aria-live="polite"></div>
      </div>
      <aside class="card" aria-labelledby="activity-title">
        <header class="card__header"><div><h2 class="card__title" id="activity-title">Recent activity</h2><p class="card__subtitle">What's been happening across Kinnest</p></div></header>
        <ol class="activity" data-region="activity" role="list"></ol>
      </aside>
    </div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);
  const form = $("composer");

  function drawComposer() {
    const fields = POST_FIELDS();
    paint(form, html`
      <div class="composer__head">${avatar(memberById(store.getState(), currentMemberId()), "sm")}<span class="composer__prompt">Share something with the family</span></div>
      ${renderFields(fields, { authorId: currentMemberId() }, "composer")}
      <div class="composer__actions"><button type="submit" class="btn btn--primary">${ic("updates")}Post update</button></div>`);
  }

  function post(u, state) {
    const author = memberById(state, u.authorId);
    return html`<article class="${cx("card post", u.pinned && "is-pinned", u.important && "is-important")}" data-id="${u.id}">
      <header class="post__head">
        ${avatar(author, "sm")}
        <div class="post__who"><strong>${author ? author.name.split(" ")[0] : "Someone"}</strong><span>${timeAgo(u.createdAt)}${u.updatedAt - u.createdAt > 60000 ? " · edited" : ""}</span></div>
        <div class="post__badges">${u.pinned ? html`<span class="post__pin" title="Pinned">${ic("pushpin", "icon--sm")}<span class="sr-only">Pinned</span></span>` : ""}${u.important ? badge("Important", "danger", true) : ""}</div>
      </header>
      <h3 class="post__title">${u.title}</h3>
      ${u.body ? html`<p class="post__body pre-wrap">${u.body}</p>` : ""}
      <footer class="post__actions">
        <button type="button" class="btn btn--ghost btn--sm" data-action="pin" aria-pressed="${String(u.pinned)}">${ic("pushpin", "icon--sm")}${u.pinned ? "Unpin" : "Pin to top"}</button>
        <span class="toolbar__spacer"></span>
        ${iconButton("edit", `Edit “${u.title}”`, 'data-action="edit"')}
        ${iconButton("trash", `Delete “${u.title}”`, 'data-action="delete"')}
      </footer>
    </article>`;
  }

  function draw() {
    const state = store.getState();
    const all = sortedUpdates(state);
    paint($("chips"), filterChips([
      { value: "all", label: "All", count: all.length },
      { value: "important", label: "Important", count: all.filter((u) => u.important).length },
      { value: "pinned", label: "Pinned", count: all.filter((u) => u.pinned).length },
    ], ui.filter));
    const items = ui.filter === "important" ? all.filter((u) => u.important) : ui.filter === "pinned" ? all.filter((u) => u.pinned) : all;
    paint($("feed"), items.length ? items.map((u) => post(u, state))
      : html`<div class="card">${emptyState({ icon: "updates", title: all.length ? "Nothing here" : "No updates yet", message: all.length ? "Try another filter." : "Post the first update: a plan, a reminder for everyone, or some good news.", compact: true })}</div>`);

    const activity = sortBy(state.activity, (a) => a.at, "desc").slice(0, 14);
    paint($("activity"), activity.length ? activity.map((a) => {
      const inner = html`<span class="activity__icon">${ic(a.icon || "sparkle", "icon--sm")}</span>
        <div><p class="activity__text">${a.message}</p><p class="activity__time">${timeAgo(a.at)}</p></div>`;
      const route = routeForCollection(a.collection);
      return route ? html`<li><a class="activity__item" href="${href(route)}">${inner}</a></li>` : html`<li class="activity__item">${inner}</li>`;
    }) : html`<li class="text-sm text-muted">Changes made across Kinnest will appear here.</li>`);
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const fields = POST_FIELDS();
    const values = readValues(form, fields);
    if (!showErrors(form, validateValues(fields, values))) return;
    postUpdate(values);
    drawComposer();
  });

  const off = combine(
    delegate(el, "click", "[data-filter]", (e, t) => { ui.filter = t.dataset.filter; draw(); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const u = id ? store.find("updates", id) : null;
      if (!u) return;
      switch (t.dataset.action) {
        case "pin": store.update("updates", u.id, { pinned: !u.pinned }); toast.info(u.pinned ? "Unpinned." : "Pinned to the top of the board."); break;
        case "edit": openUpdateForm(u); break;
        case "delete": deleteWithUndo({ collection: "updates", record: u, label: u.title, noun: "Update", icon: "updates" }); break;
      }
    }),
    store.subscribe((ev) => {
      if (store.touches(ev, "members")) drawComposer();
      draw(); // activity changes with every write
    }),
  );

  drawComposer();
  draw();
  focusRecord(el, params.focus);
  return off;
}
