/**
 * Kinnest: theme handling.
 * Applies "light", "dark" or "system" (follows the OS) to <html data-theme>.
 */

const media = window.matchMedia?.("(prefers-color-scheme: dark)");
let preference = "light";

export function resolveTheme(pref = preference) {
  if (pref === "system") return media?.matches ? "dark" : "light";
  return pref === "dark" ? "dark" : "light";
}

export function applyTheme(pref) {
  preference = pref;
  const theme = resolveTheme(pref);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#1C1714" : "#F8F4EF");
  return theme;
}

media?.addEventListener?.("change", () => {
  if (preference === "system") applyTheme("system");
});
