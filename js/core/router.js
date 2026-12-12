/**
 * Kinnest: hash router.
 *
 * URLs look like  #/groceries  or  #/groceries?filter=pending&focus=gro_123
 * Hash routing works on any static host (GitHub Pages, Netlify) with no
 * server rewrites.
 *
 * Each page module exports `render(ctx)` and may return a cleanup function,
 * which the router calls before leaving the page (to remove listeners and
 * store subscriptions). This prevents duplicate event handlers.
 */

import { ROUTES, DEFAULT_ROUTE, routeByPath } from "../config/routes.js";

const listeners = new Set();
let current = null; // { route, params }
let cleanup = null;
let outlet = null;
let renderToken = 0;
let hasRendered = false;

/** Parse the current location hash into { route, params }. */
export function parseHash(hash = location.hash) {
  const clean = hash.replace(/^#\/?/, "");
  const [path, query = ""] = clean.split("?");
  const route = routeByPath(path) ?? routeByPath(DEFAULT_ROUTE);
  const params = Object.fromEntries(new URLSearchParams(query));
  return { route, params, known: Boolean(routeByPath(path)) || path === "" };
}

/** Build a hash URL: href("groceries", { filter: "pending" }) → "#/groceries?filter=pending". */
export function href(routeId, params = {}) {
  const route = ROUTES.find((r) => r.id === routeId);
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")).toString();
  return `#/${route ? route.path : DEFAULT_ROUTE}${qs ? `?${qs}` : ""}`;
}

/** Navigate programmatically. */
export function navigate(routeId, params = {}, { replace = false } = {}) {
  const url = href(routeId, params);
  if (replace) {
    history.replaceState(null, "", url);
    handleChange();
  } else if (location.hash === url) {
    handleChange(); // re-render (e.g. focusing a search result on the same page)
  } else {
    location.hash = url;
  }
}

/** Update query params on the current route without re-rendering (filters, tabs). */
export function setParams(params) {
  if (!current) return;
  const merged = { ...current.params, ...params };
  history.replaceState(null, "", href(current.route.id, merged));
  current.params = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined && v !== null && v !== ""));
}

export const getCurrent = () => current;

/** Subscribe to route changes: fn({ route, params }). */
export function onRouteChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function handleChange() {
  const { route, params, known } = parseHash();
  if (!known) {
    history.replaceState(null, "", href(DEFAULT_ROUTE));
  }

  const token = ++renderToken;
  if (typeof cleanup === "function") {
    try { cleanup(); } catch (err) { console.error("[router] cleanup failed", err); }
  }
  cleanup = null;
  current = { route, params };
  listeners.forEach((fn) => fn(current));

  outlet.setAttribute("aria-busy", "true");
  outlet.classList.add("is-loading");

  try {
    const mod = await route.load();
    if (token !== renderToken) return; // a newer navigation started meanwhile
    outlet.innerHTML = "";
    outlet.classList.remove("is-loading");
    const view = document.createElement("div");
    view.className = `page page--${route.id}`;
    outlet.appendChild(view);
    cleanup = (await mod.render({ el: view, route, params })) ?? null;
    if (token !== renderToken && typeof cleanup === "function") cleanup();
    // After in-app navigation, move focus to the new page heading so
    // screen-reader and keyboard users land on the new content.
    if (hasRendered && token === renderToken && !params.focus) {
      view.querySelector("[data-page-title]")?.focus({ preventScroll: true });
    }
    hasRendered = true;
  } catch (err) {
    console.error(`[router] failed to render "${route.id}"`, err);
    if (token !== renderToken) return;
    outlet.classList.remove("is-loading");
    outlet.innerHTML = `
      <div class="page-error card" role="alert">
        <h2>Something went wrong</h2>
        <p class="text-muted">This page couldn't be displayed. Your data is safe. Try reloading the page.</p>
        <button class="btn btn--secondary" type="button" onclick="location.reload()">Reload</button>
      </div>`;
  } finally {
    if (token === renderToken) outlet.removeAttribute("aria-busy");
  }
}

/** Start listening. `outletEl` is the element pages render into. */
export function startRouter(outletEl) {
  outlet = outletEl;
  window.addEventListener("hashchange", handleChange);
  if (!location.hash) history.replaceState(null, "", href(DEFAULT_ROUTE));
  return handleChange();
}
