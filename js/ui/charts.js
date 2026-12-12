/**
 * Kinnest: lightweight charts built from HTML (no chart library).
 *
 * HTML columns keep text crisp at any size and inherit the theme. Every chart:
 *  - is backed by a real <table> (toggle "View as table"), so no value is
 *    only available on hover,
 *  - shows a tooltip on hover AND keyboard focus (each mark is a button),
 *  - follows the mark specs: ≤ 24px columns with 4px rounded data-ends,
 *    hairline gridlines, a single y-axis, values labelled selectively.
 */

import { html, raw, cx } from "../core/utils.js";

/** Round an axis maximum up to a clean value (1, 2, 2.5, 5 × 10^k) and return ticks. */
export function niceTicks(max, count = 4) {
  if (!(max > 0)) return { max: 1, ticks: [0, 1] };
  const rough = max / count;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough);
  const top = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { max: top, ticks };
}

/**
 * Column chart for one series.
 * @param {object} o
 * @param {{ key, label, longLabel, value, current? }[]} o.data
 * @param {(n:number)=>string} o.format      full value format (tooltip, labels, table)
 * @param {(n:number)=>string} o.formatAxis  compact axis format
 * @param {{ value:number, label:string }} [o.reference]  e.g. the monthly budget
 * @param {string} o.caption   accessible name / table caption
 */
export function columnChart({ data, format, formatAxis, reference = null, caption, valueHeader = "Amount", categoryHeader = "Month" }) {
  const peak = Math.max(...data.map((d) => d.value), reference?.value ?? 0);
  const { max, ticks } = niceTicks(peak);
  const pct = (v) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  return html`<figure class="chart" data-chart>
    ${reference && reference.value > 0 ? html`<p class="chart-legend"><span class="chart-legend__line" aria-hidden="true"></span>${reference.label} · ${format(reference.value)}</p>` : ""}
    <div class="colchart">
      <div class="colchart__axis" aria-hidden="true">${ticks.map((t) => html`<span style="bottom:${pct(t)}">${formatAxis(t)}</span>`)}</div>
      <div class="colchart__plot">
        ${ticks.map((t) => html`<span class="colchart__grid" style="bottom:${pct(t)}" aria-hidden="true"></span>`)}
        ${reference && reference.value > 0 ? html`<span class="colchart__ref" style="bottom:${pct(reference.value)}" aria-hidden="true"></span>` : ""}
        <div class="colchart__cols">
          ${data.map((d) => html`<div class="${cx("colchart__col", d.current && "is-current")}">
            ${d.current && d.value > 0 ? html`<span class="colchart__value" style="bottom:${pct(d.value)}">${format(d.value)}</span>` : ""}
            <button type="button" class="colchart__bar" style="height:${pct(d.value)}"
              data-tip-title="${d.longLabel ?? d.label}" data-tip-value="${format(d.value)}"${raw(reference?.value > 0 ? ` data-tip-note="${Math.round((d.value / reference.value) * 100)}% of ${escapeAttr(reference.label.toLowerCase())}"` : "")}
              aria-label="${d.longLabel ?? d.label}: ${format(d.value)}"></button>
          </div>`)}
        </div>
      </div>
      <div class="colchart__labels" aria-hidden="true">${data.map((d) => html`<span class="${cx(d.current && "is-current")}">${d.label}</span>`)}</div>
    </div>
    <table class="chart-table" hidden>
      <caption class="sr-only">${caption}</caption>
      <thead><tr><th scope="col">${categoryHeader}</th><th scope="col">${valueHeader}</th>${reference ? html`<th scope="col">% of ${reference.label.toLowerCase()}</th>` : ""}</tr></thead>
      <tbody>${data.map((d) => html`<tr><th scope="row">${d.longLabel ?? d.label}</th><td class="numeric">${format(d.value)}</td>${reference ? html`<td class="numeric">${reference.value > 0 ? `${Math.round((d.value / reference.value) * 100)}%` : "—"}</td>` : ""}</tr>`)}</tbody>
    </table>
  </figure>`;
}

const escapeAttr = (s) => String(s).replace(/[&"<>]/g, (c) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;", ">": "&gt;" })[c]);

/** Toggle button text for chart ↔ table. */
export const tableToggle = (id) => html`<button type="button" class="btn btn--ghost btn--sm" data-table-toggle="${id}" aria-pressed="false">View as table</button>`;

/**
 * Wire tooltips (hover + focus) and table toggles inside `root`.
 * Returns a cleanup function.
 */
export function bindCharts(root) {
  const tip = document.createElement("div");
  tip.className = "chart-tip";
  tip.setAttribute("role", "tooltip");
  tip.hidden = true;
  const value = document.createElement("strong");
  const title = document.createElement("span");
  const note = document.createElement("span");
  note.className = "chart-tip__note";
  tip.append(value, title, note);
  document.body.appendChild(tip);

  const show = (mark) => {
    value.textContent = mark.dataset.tipValue ?? "";
    title.textContent = mark.dataset.tipTitle ?? "";
    note.textContent = mark.dataset.tipNote ?? "";
    note.hidden = !mark.dataset.tipNote;
    tip.hidden = false;
    const r = mark.getBoundingClientRect();
    const t = tip.getBoundingClientRect();
    let left = r.left + r.width / 2 - t.width / 2;
    left = Math.max(8, Math.min(window.innerWidth - t.width - 8, left));
    const top = Math.max(8, r.top - t.height - 10);
    tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  };
  const hide = () => { tip.hidden = true; };

  const over = (e) => { const m = e.target instanceof Element && e.target.closest("[data-tip-value]"); if (m && root.contains(m)) show(m); };
  const out = (e) => { const m = e.target instanceof Element && e.target.closest("[data-tip-value]"); if (m && !m.contains(e.relatedTarget)) hide(); };
  const click = (e) => {
    const btn = e.target instanceof Element && e.target.closest("[data-table-toggle]");
    if (!btn || !root.contains(btn)) return;
    const fig = root.querySelector(`#${CSS.escape(btn.dataset.tableToggle)} [data-chart]`) ?? root.querySelector(`#${CSS.escape(btn.dataset.tableToggle)}`);
    if (!fig) return;
    const on = btn.getAttribute("aria-pressed") !== "true";
    btn.setAttribute("aria-pressed", String(on));
    btn.textContent = on ? "View as chart" : "View as table";
    fig.querySelectorAll(".chart-table").forEach((t) => { t.hidden = !on; });
    fig.querySelectorAll(".colchart, .hbars").forEach((c) => { c.hidden = on; });
  };
  root.addEventListener("pointerover", over);
  root.addEventListener("pointerout", out);
  root.addEventListener("focusin", over);
  root.addEventListener("focusout", hide);
  root.addEventListener("click", click);
  window.addEventListener("scroll", hide, true);
  return () => {
    root.removeEventListener("pointerover", over);
    root.removeEventListener("pointerout", out);
    root.removeEventListener("focusin", over);
    root.removeEventListener("focusout", hide);
    root.removeEventListener("click", click);
    window.removeEventListener("scroll", hide, true);
    tip.remove();
  };
}

/**
 * Horizontal bars with direct value labels (category breakdowns).
 * One series, so one hue: the category is identified by its text label.
 */
export function barList({ data, format, caption, categoryHeader = "Category", valueHeader = "Amount" }) {
  const max = Math.max(...data.map((d) => d.value), 1);
  const total = data.reduce((t, d) => t + d.value, 0) || 1;
  return html`<figure class="chart" data-chart>
    <ul class="hbars" role="list">
      ${data.map((d) => html`<li class="hbars__row">
        <span class="hbars__label">${d.label}</span>
        <span class="hbars__value numeric">${format(d.value)} <span class="text-muted">· ${Math.round((d.value / total) * 100)}%</span></span>
        <span class="hbars__track"><span class="hbars__fill" style="width:${Math.max(1.5, (d.value / max) * 100)}%"></span></span>
      </li>`)}
    </ul>
    <table class="chart-table" hidden>
      <caption class="sr-only">${caption}</caption>
      <thead><tr><th scope="col">${categoryHeader}</th><th scope="col">${valueHeader}</th><th scope="col">Share</th></tr></thead>
      <tbody>${data.map((d) => html`<tr><th scope="row">${d.label}</th><td class="numeric">${format(d.value)}</td><td class="numeric">${Math.round((d.value / total) * 100)}%</td></tr>`)}</tbody>
    </table>
  </figure>`;
}
