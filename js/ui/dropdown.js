/**
 * Kinnest: popover / dropdown behaviour.
 *
 * Connects a trigger button to a panel: toggles aria-expanded, closes on
 * outside click and Escape (returning focus to the trigger), and supports
 * arrow-key navigation between [role="menuitem"] elements.
 */

const openPopovers = new Set();

export function createPopover(trigger, panel, { onOpen, onClose, focusFirst = true } = {}) {
  let isOpen = false;
  trigger.setAttribute("aria-expanded", "false");
  if (panel.id) trigger.setAttribute("aria-controls", panel.id);
  panel.hidden = true;

  const items = () => [...panel.querySelectorAll('[role="menuitem"]:not([disabled]), [role="menuitemradio"]:not([disabled])')];

  function open() {
    if (isOpen) return;
    openPopovers.forEach((p) => p !== api && p.close({ restoreFocus: false }));
    isOpen = true;
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => panel.classList.add("is-open"));
    openPopovers.add(api);
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKey, true);
    onOpen?.();
    if (focusFirst) items()[0]?.focus();
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen) return;
    isOpen = false;
    panel.classList.remove("is-open");
    panel.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    openPopovers.delete(api);
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
    onClose?.();
    if (restoreFocus) trigger.focus();
  }

  function onOutside(e) {
    if (!panel.contains(e.target) && !trigger.contains(e.target)) close({ restoreFocus: false });
  }

  function onKey(e) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const list = items();
    if (!list.length || !panel.contains(document.activeElement)) return;
    e.preventDefault();
    const i = list.indexOf(document.activeElement);
    const next = { ArrowDown: (i + 1) % list.length, ArrowUp: (i - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
    list[next].focus();
  }

  const onTrigger = (e) => {
    e.preventDefault();
    isOpen ? close() : open();
  };
  trigger.addEventListener("click", onTrigger);

  const api = {
    open,
    close,
    get isOpen() { return isOpen; },
    destroy() {
      close({ restoreFocus: false });
      trigger.removeEventListener("click", onTrigger);
    },
  };
  return api;
}

export const closeAllPopovers = () => openPopovers.forEach((p) => p.close({ restoreFocus: false }));
