/** Block manual editor input while allowing session controls and viewport navigation. */
export function installManualEditingGuard(isActive: () => boolean): void {
  let spaceDown = false;
  let pan: { x: number; y: number } | null = null;

  const element = (event: Event): Element | null => event.target instanceof Element ? event.target : null;
  const stop = (event: Event): void => { event.preventDefault(); event.stopImmediatePropagation(); };
  const onCanvas = (target: Element | null): boolean => !!target?.closest("#canvas-container");
  const allowedControl = (target: Element | null): boolean => !!target?.closest("#mcp-session-stop, #btn-zoom-in, #btn-zoom-out, #btn-zoom-fit, .canvas-scrollbar");
  const pageThumb = (target: Element | null): boolean => !!target?.closest("#page-strip-items .page-thumb") && !target.closest(".page-del-btn");

  window.addEventListener("keydown", (event) => {
    if (!isActive()) return;
    if (event.key === "Tab") return;
    if (event.code === "Space" && !event.repeat) spaceDown = true;
    if (event.target instanceof Element && event.target.closest("#mcp-session-stop") && (event.key === "Enter" || event.key === " ")) return;
    stop(event);
  }, true);
  window.addEventListener("keyup", (event) => {
    if (event.code === "Space") spaceDown = false;
    if (isActive() && !(event.target instanceof Element && event.target.closest("#mcp-session-stop") && (event.key === "Enter" || event.key === " "))) stop(event);
  }, true);
  window.addEventListener("blur", () => { spaceDown = false; pan = null; });

  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "dblclick", "contextmenu", "touchstart", "touchend", "dragstart", "dragover", "drop", "paste", "cut", "beforeinput", "input", "change"]) {
    window.addEventListener(type, (event) => {
      if (!isActive()) { pan = null; return; }
      const target = element(event);
      if (type === "mouseup") pan = null;
      if (allowedControl(target) && !["dragstart", "dragover", "drop", "paste", "cut", "beforeinput", "input", "change", "contextmenu"].includes(type)) return;
      if (["pointerdown", "pointerup", "mousedown", "mouseup", "click"].includes(type) && pageThumb(target)) return;
      if (type === "mousedown" && onCanvas(target)) {
        const mouse = event as MouseEvent;
        if (mouse.button === 1 || (mouse.button === 0 && spaceDown)) {
          pan = { x: mouse.clientX, y: mouse.clientY };
        }
      }
      stop(event);
    }, true);
  }

  window.addEventListener("mousemove", (event) => {
    if (!isActive()) { pan = null; return; }
    if (!pan) return;
    const dx = event.clientX - pan.x, dy = event.clientY - pan.y;
    pan = { x: event.clientX, y: event.clientY };
    window.dispatchEvent(new CustomEvent("mcp-manual-pan", { detail: { dx, dy } }));
    stop(event);
  }, true);
  window.addEventListener("wheel", (event) => {
    if (isActive() && !onCanvas(element(event)) && !element(event)?.closest("#page-strip")) stop(event);
  }, { capture: true, passive: false });
}
