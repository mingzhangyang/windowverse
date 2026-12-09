// U1: one editor DOM, one active pane, two responsive presentations.
// Pane selection is UI-only and never writes to EditorState.
export function wireEditorChrome(): void {
  const $ = (id: string) => document.getElementById(id)!;
  const mq = window.matchMedia("(max-width:760px) and (orientation:portrait), (max-width:599px)");
  const panel = $("panel");
  const scroll = $("panelScroll");
  const nav = $("editorNav");
  const share = $("btnShare");
  const actions = $("headerActions");
  const handle = $("sheetHandle");
  const options = $("editorOptions") as HTMLDetailsElement;
  const summary = options.querySelector<HTMLElement>("summary")!;
  function closeOptions(restoreFocus: boolean): void {
    if (!options.open) return;
    options.open = false;
    if (restoreFocus) summary.focus();
  }
  $("btnReset").addEventListener("click", () => closeOptions(true));
  $("langToggle").addEventListener("click", () => closeOptions(true));
  document.addEventListener("pointerdown", (e) => {
    if (e.target instanceof Node && !options.contains(e.target)) closeOptions(false);
  });
  options.addEventListener("focusout", (e) => {
    if (e.relatedTarget instanceof Node && !options.contains(e.relatedTarget)) closeOptions(false);
  });
  const buttons = [...nav.querySelectorAll<HTMLButtonElement>("button[data-pane]")];
  const panes = [...scroll.querySelectorAll<HTMLElement>("[data-editor-pane]")];
  let active = "write";
  let expanded = false;
  function activeButton(): HTMLButtonElement | undefined {
    return buttons.find((b) => b.dataset.pane === active);
  }
  function editableInPanel(): HTMLElement | null {
    const focused = document.activeElement;
    return focused instanceof HTMLElement && scroll.contains(focused) &&
      focused.matches("textarea, input[type=text], input[type=number]") ? focused : null;
  }
  function render(): void {
    const mobile = mq.matches;
    const target = mobile ? nav : actions;
    const focused = document.activeElement === share;
    if (share.parentElement !== target) {
      target.appendChild(share);
      if (focused) share.focus();
    }
    scroll.hidden = mobile && !expanded;
    panel.classList.toggle("sheet-open", mobile && expanded);
    for (const pane of panes) pane.hidden = pane.dataset.editorPane !== active;
    for (const button of buttons) {
      const selected = button.dataset.pane === active;
      if (mobile) {
        button.removeAttribute("aria-pressed");
        button.setAttribute("aria-expanded", String(selected && expanded));
      } else {
        button.removeAttribute("aria-expanded");
        button.setAttribute("aria-pressed", String(selected));
      }
    }
    handle.hidden = !mobile || !expanded;
  }
  function collapse(): void {
    expanded = false;
    render();
    activeButton()?.focus();
  }
  for (const button of buttons) button.addEventListener("click", () => {
    const next = button.dataset.pane!;
    if (mq.matches && expanded && next === active) {
      collapse();
      return;
    }
    active = next;
    expanded = mq.matches;
    render();
    scroll.scrollTop = 0;
  });
  handle.addEventListener("click", collapse);
  mq.addEventListener("change", () => {
    const focusedInPanel = scroll.contains(document.activeElement);
    const focusedHandle = document.activeElement === handle;
    // A keyboard can cross the orientation breakpoint without a device rotation.
    // Keep the active field mounted and the Dock open when returning to portrait.
    const focusedEditable = editableInPanel();
    expanded = mq.matches && focusedEditable !== null;
    render();
    if ((mq.matches && focusedInPanel && !focusedEditable) || focusedHandle) activeButton()?.focus();
    syncKeyboard();
  });
  document.addEventListener("keydown", (e) => {
    if (!e.defaultPrevented && !e.isComposing && e.key === "Escape" && options.open) {
      e.preventDefault();
      closeOptions(true);
      return;
    }
    if (e.defaultPrevented || e.isComposing || e.key !== "Escape" ||
        !mq.matches || !expanded || !$("shareSheet").hidden ||
        document.body.classList.contains("immersive") || document.fullscreenElement) return;
    e.preventDefault();
    collapse();
  });
  // The soft keyboard may contract only the visual viewport (Safari) or
  // the layout viewport. Track the last full layout height at the same width,
  // independent of the Dock/side-panel breakpoint, and ignore pinch zoom.
  const viewport = window.visualViewport;
  const root = document.documentElement;
  let layoutWidth = window.innerWidth;
  let layoutHeight = window.innerHeight;
  function syncKeyboard(): void {
    const focused = editableInPanel();
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (!focused || width !== layoutWidth || height > layoutHeight) {
      layoutWidth = width;
      layoutHeight = height;
    }
    const visualHeight = viewport?.height ?? height;
    const contracted = (viewport?.scale ?? 1) === 1 &&
      (visualHeight < height - 100 || height < layoutHeight - 100);
    const open = focused !== null && contracted && !document.body.classList.contains("immersive") &&
      !document.fullscreenElement;
    document.body.classList.toggle("keyboard-editing", open);
    if (focused && open) {
      root.style.setProperty("--app-height", Math.round(visualHeight) + "px");
      // Resize the scrollport first, then reveal the field without moving focus.
      requestAnimationFrame(() => {
        if (editableInPanel() === focused && document.body.classList.contains("keyboard-editing")) {
          focused.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      });
    } else root.style.removeProperty("--app-height");
  }
  viewport?.addEventListener("resize", syncKeyboard);
  window.addEventListener("resize", syncKeyboard);
  document.addEventListener("focusin", syncKeyboard);
  document.addEventListener("focusout", () => queueMicrotask(syncKeyboard));
  document.addEventListener("fullscreenchange", () => {
    closeOptions(false);
    syncKeyboard();
  });
  document.body.classList.add("editor-chrome-ready");
  render();
}
