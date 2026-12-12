/**
 * Documents: important family papers with files kept in this browser
 * (IndexedDB). Upload, preview, download, and expiry tracking.
 */

import { html, render as paint, cx, debounce, matches, sortBy, formatBytes, downloadBlob } from "../core/utils.js";
import { formatDate, relativeDay, daysUntil, relativePhrase } from "../core/format.js";
import * as store from "../core/store.js";
import { memberById } from "../core/selectors.js";
import { setParams } from "../core/router.js";
import { formModal, FieldError } from "../ui/form.js";
import { openModal } from "../ui/modal.js";
import { toast } from "../ui/toast.js";
import { pageHeader, emptyState, filterChips, searchInput, avatar, memberOptions, focusRecord, badge, ic } from "../ui/components.js";
import { delegate, combine, actorName, deleteWithUndo, rememberCategory, toolbarSelect, iconButton, resultCount } from "../ui/kit.js";
import { remindAbout } from "../ui/connections.js";
import { validateFile, saveFile, getFile, deleteFile, describeType, isPreviewable, ACCEPT_ATTRIBUTE, MAX_FILE_SIZE, estimateStorage } from "../core/files.js";

const EXPIRING_DAYS = 30;

export function expiryStatus(doc) {
  if (!doc.expiryDate) return null;
  const n = daysUntil(doc.expiryDate);
  if (n < 0) return { tone: "danger", label: `Expired ${relativePhrase(doc.expiryDate)}` };
  if (n <= EXPIRING_DAYS) return { tone: "warning", label: `Expires ${relativePhrase(doc.expiryDate)}` };
  return { tone: "", label: `Valid until ${formatDate(doc.expiryDate)}` };
}

function fileKind(doc) {
  if (!doc.hasFile) return { icon: "file", label: "No file", cls: "none" };
  if (doc.fileType.startsWith("image/")) return { icon: "image", label: "Image", cls: "image" };
  if (doc.fileType === "application/pdf" || /\.pdf$/i.test(doc.fileName)) return { icon: "file", label: "PDF", cls: "pdf" };
  if (/sheet|excel|\.xlsx?$/i.test(doc.fileType + doc.fileName)) return { icon: "file", label: "Sheet", cls: "sheet" };
  return { icon: "file", label: describeType(doc.fileType, doc.fileName).split(" ")[0], cls: "doc" };
}

export function openDocumentForm(record = null, defaults = {}) {
  const settings = store.getSettings();
  formModal({
    title: record ? "Edit document" : "Add a document",
    description: record ? "" : "Files stay in this browser on this device. They aren't uploaded anywhere.",
    submitLabel: record ? "Save changes" : "Save document",
    values: record ?? { category: settings.documentCategories[0], ...defaults },
    fields: [
      { name: "title", label: "Document name", required: true, maxLength: 80, placeholder: "e.g. Car insurance policy", autofocus: true, span: "full" },
      { name: "category", label: "Category", type: "combo", options: settings.documentCategories, required: true, maxLength: 40 },
      { name: "memberId", label: "Belongs to", type: "member", options: memberOptions(store.all("members")) },
      { name: "expiryDate", label: "Expires or renews on", type: "date", hint: "Optional. Kinnest warns you 30 days before." },
      {
        name: "file", label: record?.hasFile ? "Replace file" : "File", type: "file", accept: ACCEPT_ATTRIBUTE,
        currentFile: record?.hasFile ? `${record.fileName} · choose a new file to replace it` : "",
        hint: `PDF, image, text, Word or Excel · up to ${MAX_FILE_SIZE / 1024 / 1024} MB. Optional, e.g. if the original is kept in a folder at home.`,
        validate: (f) => (f ? validateFile(f) : ""),
      },
      { name: "notes", label: "Notes", type: "textarea", rows: 2, maxLength: 300, placeholder: "Where the original is kept, policy number, etc." },
    ],
    onSubmit: async (v) => {
      const { file, ...meta } = v;
      rememberCategory("documentCategories", meta.category);
      const fileMeta = file ? { fileName: file.name, fileType: file.type || "application/octet-stream", fileSize: file.size, hasFile: true } : {};
      if (record) {
        if (file) {
          try { await saveFile(record.id, file); } catch (err) { throw new FieldError("file", friendlyStorageError(err)); }
        }
        store.update("documents", record.id, { ...meta, ...fileMeta }, file ? { activity: `${actorName()} replaced the file for ${meta.title}`, icon: "documents" } : {});
        toast.success(`${meta.title} updated.`);
      } else {
        const doc = store.add("documents", { ...meta, ...fileMeta, hasFile: false }, {});
        if (file) {
          try {
            await saveFile(doc.id, file);
          } catch (err) {
            store.remove("documents", doc.id);
            throw new FieldError("file", friendlyStorageError(err));
          }
          store.update("documents", doc.id, fileMeta);
        }
        store.recordActivity(`${actorName()} added ${meta.title} to documents`, "documents", "documents");
        toast.success(file ? `${meta.title} saved with ${file.name}.` : `${meta.title} saved without a file.`, { title: "Document added" });
      }
    },
  });
}

function friendlyStorageError(err) {
  if (err?.name === "QuotaExceededError") return "The browser has run out of space for files. Delete some documents and try again.";
  return err?.message || "The file couldn't be saved in this browser.";
}

async function openFile(doc) {
  try {
    const blob = await getFile(doc.id);
    if (!blob) {
      toast.error("The file for this document isn't in this browser. It may have been added on another device or the site data was cleared.", { title: "File missing" });
      return null;
    }
    return blob;
  } catch (err) {
    toast.error(friendlyStorageError(err), { title: "Couldn't open file" });
    return null;
  }
}

async function previewDocument(doc) {
  const blob = await openFile(doc);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  let body;
  if (doc.fileType.startsWith("image/")) body = html`<img class="doc-preview__image" src="${url}" alt="${doc.title}">`;
  else if (doc.fileType === "application/pdf") body = html`<iframe class="doc-preview__frame" src="${url}" title="${doc.title}"></iframe>`;
  else body = html`<pre class="doc-preview__text">${(await blob.text()).slice(0, 200000)}</pre>`;
  const modal = openModal({
    title: doc.title,
    description: `${doc.fileName} · ${formatBytes(doc.fileSize)}`,
    size: "lg",
    className: "modal--preview",
    body: html`<div class="doc-preview">${body}</div>`,
    footer: html`<button type="button" class="btn btn--secondary" data-close>Close</button>
      <button type="button" class="btn btn--primary" data-download>${ic("download")}Download</button>`,
    onClose: () => URL.revokeObjectURL(url),
  });
  modal.dialog.querySelector("[data-download]").addEventListener("click", () => downloadBlob(blob, doc.fileName));
}

async function downloadDocument(doc) {
  const blob = await openFile(doc);
  if (blob) downloadBlob(blob, doc.fileName || `${doc.title}`);
}

export function render({ el, params }) {
  const ui = { q: "", filter: ["all", "expiring", "nofile"].includes(params.filter) ? params.filter : "all", category: "all", member: params.member || "all", sort: "recent" };

  paint(el, html`
    ${pageHeader({
      title: "Documents",
      description: "Keep copies of important papers in one place, and know before anything expires.",
      actions: html`<button type="button" class="btn btn--primary" data-action="add">${ic("upload")}Add document</button>`,
    })}
    <div class="notice" role="note">${ic("info")}<div class="notice__body"><p>Files are stored privately <strong>in this browser on this device</strong>. They aren't synced or backed up, and clearing this site's data deletes them. Keep originals safe. <span data-region="usage"></span></p></div></div>
    <div class="toolbar">
      ${searchInput("Search documents…")}
      <div data-region="chips"></div>
      <span class="toolbar__spacer"></span>
      <div data-region="category"></div>
      <div data-region="member"></div>
      ${toolbarSelect("sort", "Sort by", [{ value: "recent", label: "Recently added" }, { value: "name", label: "Name (A–Z)" }, { value: "expiry", label: "Expiry date" }], ui.sort)}
    </div>
    <div data-region="list"></div>`);

  const $ = (r) => el.querySelector(`[data-region="${r}"]`);

  estimateStorage().then((est) => {
    if (!est || !el.isConnected) return;
    const docs = store.all("documents").filter((d) => d.hasFile);
    $("usage").textContent = `${docs.length} ${docs.length === 1 ? "file" : "files"} · ${formatBytes(docs.reduce((t, d) => t + d.fileSize, 0))} used.`;
  });

  function card(doc) {
    const kind = fileKind(doc);
    const exp = expiryStatus(doc);
    const who = memberById(store.getState(), doc.memberId);
    const canPreview = doc.hasFile && isPreviewable(doc.fileType);
    return html`<article class="${cx("card doc-card", exp?.tone === "danger" && "is-expired")}" data-id="${doc.id}">
      <div class="doc-card__top">
        <span class="${cx("doc-card__type", `doc-card__type--${kind.cls}`)}">${ic(kind.icon)}<span>${kind.label}</span></span>
        <div class="list-item__actions">
          ${iconButton("edit", `Edit ${doc.title}`, 'data-action="edit"')}
          ${iconButton("trash", `Delete ${doc.title}`, 'data-action="delete"')}
        </div>
      </div>
      <h3 class="doc-card__title">${doc.title}</h3>
      <p class="doc-card__meta">
        ${badge(doc.category)}
        ${who ? html`<span class="doc-card__owner">${avatar(who, "xs")}${who.name.split(" ")[0]}</span>` : html`<span class="text-subtle">Whole family</span>`}
      </p>
      ${exp ? html`<p class="${cx("doc-card__expiry", exp.tone && `text-${exp.tone}`)}">${ic(exp.tone ? "alert" : "calendar", "icon--sm")}${exp.label}
        <button type="button" class="btn btn--ghost btn--sm doc-card__remind" data-action="remind">${ic("reminders", "icon--sm")}Remind me</button></p>` : ""}
      ${doc.notes ? html`<p class="doc-card__notes">${doc.notes}</p>` : ""}
      <footer class="doc-card__footer">
        ${doc.hasFile ? html`
          <span class="doc-card__file" title="${doc.fileName}">${doc.fileName} · ${formatBytes(doc.fileSize)}</span>
          <span class="doc-card__buttons">
            ${canPreview ? html`<button type="button" class="btn btn--secondary btn--sm" data-action="preview">${ic("eye", "icon--sm")}View</button>` : ""}
            ${iconButton("download", `Download ${doc.fileName}`, 'data-action="download"')}
          </span>`
        : html`<span class="doc-card__file text-subtle">No file attached</span>
          <button type="button" class="btn btn--ghost btn--sm" data-action="edit">${ic("upload", "icon--sm")}Attach file</button>`}
      </footer>
    </article>`;
  }

  function draw() {
    const state = store.getState();
    const all = state.documents;
    const expiring = all.filter((d) => expiryStatus(d)?.tone);
    const noFile = all.filter((d) => !d.hasFile);
    paint($("chips"), filterChips([
      { value: "all", label: "All", count: all.length },
      { value: "expiring", label: "Expiring", count: expiring.length },
      { value: "nofile", label: "No file", count: noFile.length },
    ], ui.filter));
    const cats = [...new Set([...state.settings.documentCategories, ...all.map((d) => d.category)])];
    if (ui.category !== "all" && !cats.includes(ui.category)) ui.category = "all";
    if (ui.member !== "all" && ui.member !== "family" && !memberById(state, ui.member)) ui.member = "all";
    paint($("category"), toolbarSelect("category", "Category", [{ value: "all", label: "All categories" }, ...cats.map((c) => ({ value: c, label: c }))], ui.category));
    paint($("member"), toolbarSelect("member", "Belongs to", [{ value: "all", label: "Anyone" }, { value: "family", label: "Whole family" }, ...state.members.map((m) => ({ value: m.id, label: m.name.split(" ")[0] }))], ui.member));

    let items = all;
    if (ui.filter === "expiring") items = expiring;
    if (ui.filter === "nofile") items = noFile;
    if (ui.category !== "all") items = items.filter((d) => d.category === ui.category);
    if (ui.member === "family") items = items.filter((d) => !d.memberId);
    else if (ui.member !== "all") items = items.filter((d) => d.memberId === ui.member);
    if (ui.q) items = items.filter((d) => matches(`${d.title} ${d.category} ${d.notes} ${d.fileName}`, ui.q));
    items = ui.sort === "name" ? sortBy(items, (d) => d.title.toLowerCase())
      : ui.sort === "expiry" ? sortBy(items, (d) => d.expiryDate || "9999-12-31")
      : sortBy(items, (d) => d.createdAt, "desc");

    if (!all.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: "documents", title: "No documents yet", message: "Add ID cards, insurance policies, school reports and other papers you need to find quickly.", action: { id: "add", label: "Add a document", icon: "upload" } })}</div>`);
      return;
    }
    if (!items.length) {
      paint($("list"), html`<div class="card">${emptyState({ icon: ui.filter === "expiring" ? "check" : "search", title: ui.filter === "expiring" && !ui.q ? "Nothing is expiring soon" : "No matching documents", action: { id: "reset", label: "Show all documents", variant: "btn--secondary" }, compact: true })}</div>`);
      return;
    }
    paint($("list"), html`${resultCount(items.length, all.length, "documents")}<h2 class="sr-only">Documents</h2><div class="doc-grid">${items.map(card)}</div>`);
  }

  const setSearch = debounce((v) => { ui.q = v.trim(); draw(); }, 120);

  const off = combine(
    delegate(el, "input", "[data-search]", (e, t) => setSearch(t.value)),
    delegate(el, "change", "[data-control]", (e, t) => { ui[t.dataset.control] = t.value; draw(); }),
    delegate(el, "click", "[data-filter]", (e, t) => { ui.filter = t.dataset.filter; setParams({ filter: ui.filter === "all" ? "" : ui.filter }); draw(); }),
    delegate(el, "click", "[data-action]", (e, t) => {
      const id = t.closest("[data-id]")?.dataset.id;
      const doc = id ? store.find("documents", id) : null;
      switch (t.dataset.action) {
        case "add": openDocumentForm(null, ui.category !== "all" ? { category: ui.category } : {}); break;
        case "edit": if (doc) openDocumentForm(doc); break;
        case "preview": if (doc) previewDocument(doc); break;
        case "remind": if (doc) remindAbout("documents", doc); break;
        case "download": if (doc) downloadDocument(doc); break;
        case "delete": if (doc) removeDocument(doc); break;
        case "reset": ui.q = ""; ui.filter = "all"; ui.category = "all"; ui.member = "all"; el.querySelector("[data-search]").value = ""; setParams({ filter: "" }); draw(); break;
      }
    }),
    store.subscribe((ev) => { if (store.touches(ev, "documents", "members", "settings")) draw(); }),
  );

  draw();
  focusRecord(el, params.focus);
  return off;
}

/** Delete with undo: the file is held in memory until the undo window passes. */
async function removeDocument(doc) {
  let blob = null;
  if (doc.hasFile) {
    try { blob = await getFile(doc.id); } catch { blob = null; }
  }
  await deleteWithUndo({
    collection: "documents",
    record: doc,
    label: doc.title,
    noun: "Document",
    icon: "documents",
    message: doc.hasFile ? `The stored file (${doc.fileName}) will be deleted from this browser too. You can undo this straight after.` : undefined,
    afterDelete: async () => { if (doc.hasFile) { try { await deleteFile(doc.id); } catch { /* already gone */ } } },
    onUndo: async () => {
      if (blob) {
        try { await saveFile(doc.id, blob); } catch { store.update("documents", doc.id, { hasFile: false }); toast.error("The document was restored, but its file couldn't be."); }
      }
    },
  });
}
