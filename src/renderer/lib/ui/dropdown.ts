type DropdownEntry = { select: HTMLSelectElement; button: HTMLElement; popup: HTMLElement; refresh(): void; destroy(): void; position(): void; close(): void; connected: boolean };
type DropdownManager = { entries: Set<DropdownEntry>; style: HTMLStyleElement; dispose(): void };
const managers = new WeakMap<Document, DropdownManager>();

export function dropdownTriggerForTarget(target: Element): HTMLElement | null {
  const manager = managers.get(target.ownerDocument);
  if (!manager) return null;
  for (const entry of manager.entries) {
    if (entry.popup.contains(target)) return entry.button;
  }
  return null;
}
const styles = `

.lumina-dropdown-trigger { box-sizing: border-box; padding: 4px 18px 4px 6px; text-align: left; position: relative; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lumina-dropdown-trigger:not(.field-select):not(.paint-opt-select) { font: inherit; color: inherit; background: var(--bg-secondary, #202027); border: 1px solid var(--border-color, #555); border-radius: 4px; }
.lumina-dropdown-trigger.field-select { padding-right: 18px; }
.image-blend-picker .lumina-dropdown-trigger { display: block; }
.lumina-dropdown-trigger::after { content: "▾"; position: absolute; right: 5px; }
.lumina-dropdown-trigger.paint-opt-select { background-image: none; }
.lumina-dropdown-trigger:focus-visible, .lumina-dropdown-option:focus-visible { outline: 2px solid var(--accent, #e94560); outline-offset: 2px; }
.lumina-dropdown-trigger:disabled { opacity: .5; }
.lumina-dropdown-popup { box-sizing: border-box; position: fixed; inset: auto; margin: 0; padding: 4px; overflow-y: auto; color: #d4d4d8; background: rgba(18, 18, 22, 0.96); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); border: 1px solid rgba(255, 255, 255, 0.1); border-radius: 8px; box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65); z-index: 2147483647; }
.lumina-dropdown-option { display: block; box-sizing: border-box; width: 100%; padding: 4px 8px; border: 0; border-radius: 5px; color: inherit; background: transparent; font: inherit; font-size: 0.72rem; text-align: left; }
.lumina-dropdown-option[aria-selected="true"] { font-weight: 600; }
.lumina-dropdown-option[data-active="true"] { background: rgba(255, 255, 255, 0.08); color: #fff; }
.lumina-dropdown-option:disabled { opacity: .5; }
`;

function managerFor(doc: Document): DropdownManager {
  const existing = managers.get(doc);
  if (existing) return existing;
  const win = doc.defaultView!;
  const entries = new Set<DropdownEntry>();
  const style = doc.createElement("style");
  style.textContent = styles;
  doc.head.appendChild(style);
  const patches: Array<() => void> = [];
  // Native property setters do not emit mutations or events.
  for (const [prototype, name] of [[win.HTMLSelectElement.prototype, "value"], [win.HTMLSelectElement.prototype, "selectedIndex"], [win.HTMLOptionElement.prototype, "selected"]] as const) {
    const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
    if (!descriptor?.set || !descriptor.configurable) continue;
    const setter = descriptor.set;
    const wrapped = function (this: HTMLSelectElement | HTMLOptionElement, value: unknown) {
      setter.call(this, value);
      for (const entry of entries) {
        if (entry.select === this || entry.select.contains(this)) entry.refresh();
      }
    };
    Object.defineProperty(prototype, name, { ...descriptor, set: wrapped });
    patches.push(() => {
      if (Object.getOwnPropertyDescriptor(prototype, name)?.set === wrapped) Object.defineProperty(prototype, name, descriptor);
    });
  }
  const observer = new win.MutationObserver((records) => {
    for (const entry of [...entries]) {
      if (entry.select.isConnected && entry.button.isConnected) entry.connected = true;
      else if (entry.connected || records.some((record) => Array.from(record.removedNodes).some((node) => node === entry.select || node === entry.button || node.contains(entry.select) || node.contains(entry.button)))) { entry.destroy(); continue; }
      const relevant = records.some((record) => {
        const target = record.target;
        if (entry.select === target || entry.select.contains(target)) return true;
        if (target instanceof win.Element && target.tagName === "FIELDSET" && target.contains(entry.select)) return true;
        if (entry.button === target || entry.button.contains(target) || entry.popup === target || entry.popup.contains(target)) return false;
        return Array.from(entry.select.labels ?? []).some((label) => label === target || label.contains(target));
      });
      if (relevant) entry.refresh();
    }
  });
  observer.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
  const outside = (event: Event) => {
    for (const entry of entries) if (!entry.button.contains(event.target as Node) && !entry.popup.contains(event.target as Node)) entry.close();
  };
  const reposition = () => { for (const entry of entries) entry.position(); };
  const reset = () => { queueMicrotask(() => { for (const entry of entries) entry.refresh(); }); };
  doc.addEventListener("pointerdown", outside);
  doc.addEventListener("scroll", reposition, true);
  doc.addEventListener("reset", reset, true);
  win.addEventListener("resize", reposition);
  const manager: DropdownManager = { entries, style, dispose() {
    observer.disconnect();
    doc.removeEventListener("pointerdown", outside);
    doc.removeEventListener("scroll", reposition, true);
    doc.removeEventListener("reset", reset, true);
    win.removeEventListener("resize", reposition);
    patches.forEach((undo) => undo());
    style.remove();
    managers.delete(doc);
  } };
  managers.set(doc, manager);
  return manager;
}

/** Enhances a single-select while retaining the native select as the source of truth.
 * Property assignments sync immediately; DOM mutations and removal sync at the next mutation checkpoint.
 * destroy() is optional for attached selects. Multiple selects are not supported.
 */
export function createDropdown(select: HTMLSelectElement): { refresh(): void; destroy(): void } {
  if (select.multiple || select.size > 1) throw new Error("Dropdown requires a single-select element");
  const doc = select.ownerDocument;
  const win = doc.defaultView!;
  const button = doc.createElement("button");
  const popup = doc.createElement("div");
  const manager = managerFor(doc);
  if ([...manager.entries].some((entry) => entry.select === select)) throw new Error("Select already has a dropdown");
  const originalStyle = select.getAttribute("style");
  const originalTabIndex = select.getAttribute("tabindex");
  const originalAriaHidden = select.getAttribute("aria-hidden");
  const id = `lumina-dropdown-${Math.random().toString(36).slice(2)}`;
  let open = false;
  let active = -1;
  let destroyed = false;
  let search = "";
  let searchTime = 0;

  button.type = "button";
  button.className = `${select.className} lumina-dropdown-trigger`;
  if (select.classList.contains("w-full")) button.style.width = "100%";
  button.setAttribute("role", "combobox");
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", id);
  popup.id = id;
  popup.className = "lumina-dropdown-popup";
  popup.setAttribute("role", "listbox");
  popup.setAttribute("popover", "manual");
  select.insertAdjacentElement("afterend", button);
  doc.body.appendChild(popup);
  select.style.position = "absolute";
  select.style.width = "1px";
  select.style.height = "1px";
  select.style.opacity = "0";
  select.style.pointerEvents = "none";
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");

  const options = () => Array.from(select.options);
  const enabled = (option: HTMLOptionElement) => !option.disabled && !(option.parentElement?.tagName === "OPTGROUP" && (option.parentElement as HTMLOptGroupElement).disabled) && !option.hidden && !option.parentElement?.hidden;
  const close = () => {
    if (!open) return;
    open = false;
    if (popup.matches(":popover-open")) popup.hidePopover();
    popup.hidden = true;
    button.setAttribute("aria-expanded", "false");
    button.removeAttribute("aria-activedescendant");
  };
  const position = () => {
    if (!open) return;
    const rect = button.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 120), win.innerWidth - margin * 2);
    popup.style.width = `${Math.max(0, width)}px`;
    popup.style.maxHeight = `${Math.max(0, Math.max(win.innerHeight - rect.bottom - margin, rect.top - margin))}px`;
    const height = popup.getBoundingClientRect().height;
    const top = rect.bottom + height <= win.innerHeight - margin || rect.top < height ? rect.bottom : rect.top - height;
    popup.style.left = `${Math.max(margin, Math.min(rect.left, win.innerWidth - width - margin))}px`;
    popup.style.top = `${Math.max(margin, top)}px`;
  };
  const render = () => {
    const opts = options();
    button.disabled = select.matches(":disabled");
    button.textContent = opts[select.selectedIndex]?.label ?? "";
    const label = select.getAttribute("aria-label") || Array.from(select.labels ?? []).map((item) => item.textContent?.trim()).filter(Boolean).join(" ") || select.title;
    const labelledby = select.getAttribute("aria-labelledby");
    if (labelledby) { button.setAttribute("aria-labelledby", labelledby); button.removeAttribute("aria-label"); }
    else { button.removeAttribute("aria-labelledby"); if (label) button.setAttribute("aria-label", label); else button.removeAttribute("aria-label"); }
    button.title = select.title;
    if (button.disabled) close();
    popup.replaceChildren();
    opts.forEach((option, index) => {
      if (option.hidden || option.parentElement?.hidden) return;
      const row = doc.createElement("button");
      row.type = "button";
      row.id = `${id}-${index}`;
      row.className = "lumina-dropdown-option";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", String(index === select.selectedIndex));
      row.dataset.active = String(index === active);
      row.tabIndex = -1;
      row.disabled = !enabled(option);
      row.textContent = option.label;
      row.addEventListener("click", () => choose(index));
      row.addEventListener("mouseenter", () => { active = index; highlight(); });
      popup.appendChild(row);
    });
    highlight();
    position();
  };
  const highlight = () => {
    for (const row of Array.from(popup.children) as HTMLElement[]) row.dataset.active = String(row.id === `${id}-${active}`);
    const row = doc.getElementById(`${id}-${active}`);
    if (open && row) { button.setAttribute("aria-activedescendant", row.id); row.scrollIntoView?.({ block: "nearest" }); }
    else button.removeAttribute("aria-activedescendant");
  };
  function choose(index: number): void {
    const option = options()[index];
    if (!option || !enabled(option) || select.matches(":disabled")) return;
    const changed = select.selectedIndex !== index;
    select.selectedIndex = index;
    close();
    render();
    button.focus();
    if (changed) {
      select.dispatchEvent(new win.Event("input", { bubbles: true }));
      select.dispatchEvent(new win.Event("change", { bubbles: true }));
      render();
    }
  }
  const show = () => {
    if (select.matches(":disabled")) return;
    open = true;
    active = select.selectedIndex;
    if (!options()[active] || !enabled(options()[active])) active = options().findIndex(enabled);
    popup.hidden = false;
    popup.showPopover();
    button.setAttribute("aria-expanded", "true");
    render();
  };
  const move = (direction: number, edge = false) => {
    const opts = options();
    let index = edge ? (direction > 0 ? -1 : opts.length) : active;
    while ((index += direction) >= 0 && index < opts.length) if (enabled(opts[index])) { active = index; break; }
    highlight();
  };
  const onKey = (event: KeyboardEvent) => {
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      if (!open) show(); else move(event.key === "ArrowUp" || event.key === "End" ? -1 : 1, event.key === "Home" || event.key === "End");
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(active); else show();
    } else if (event.key === "Escape" && open) { event.preventDefault(); close(); }
    else if (event.key === "Tab") close();
    else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      const now = Date.now();
      search = now - searchTime > 700 ? event.key : search + event.key;
      searchTime = now;
      if (!open) show();
      const query = search.toLocaleLowerCase();
      const index = options().findIndex((option) => enabled(option) && option.label.toLocaleLowerCase().startsWith(query));
      if (index >= 0) { active = index; highlight(); }
    }
  };
  const onClick = () => { if (open) close(); else show(); };
  const onFocus = () => button.focus();
  const refresh = () => { if (!destroyed) render(); };
  const entry: DropdownEntry = { select, button, popup, refresh, position, close, connected: select.isConnected && button.isConnected, destroy };
  button.addEventListener("click", onClick);
  button.addEventListener("keydown", onKey);
  select.addEventListener("focus", onFocus);
  select.addEventListener("input", refresh);
  select.addEventListener("change", refresh);
  popup.hidden = true;
  manager.entries.add(entry);
  refresh();
  function destroy() {
    if (destroyed) return;
    close(); destroyed = true;
    button.removeEventListener("click", onClick); button.removeEventListener("keydown", onKey);
    select.removeEventListener("focus", onFocus); select.removeEventListener("input", refresh); select.removeEventListener("change", refresh);
    manager.entries.delete(entry);
    button.remove(); popup.remove();
    for (const [name, value] of [["style", originalStyle], ["tabindex", originalTabIndex], ["aria-hidden", originalAriaHidden]] as [string, string | null][]) {
      if (value === null) select.removeAttribute(name); else select.setAttribute(name, value);
    }
    if (!manager.entries.size) manager.dispose();
  }
  return { refresh, destroy };
}
