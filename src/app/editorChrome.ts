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
  const buttons = [...nav.querySelectorAll<HTMLButtonElement>("button[data-pane]")];
  const panes = [...scroll.querySelectorAll<HTMLElement>("[data-editor-pane]")];
  let active = "write";
  let expanded = false;
  function activeButton(): HTMLButtonElement | undefined {
    return buttons.find((b) => b.dataset.pane === active);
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
    expanded = false;
    render();
    if ((mq.matches && focusedInPanel) || focusedHandle) activeButton()?.focus();
  });
  document.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || e.isComposing || e.key !== "Escape" ||
        !mq.matches || !expanded || !$("shareSheet").hidden ||
        document.body.classList.contains("immersive") || document.fullscreenElement) return;
    e.preventDefault();
    collapse();
  });
  // A focused field may be covered by the soft keyboard on mobile Safari.
  // Use the visual viewport only for a contracted, unzoomed editing viewport.
  const viewport = window.visualViewport;
  const root = document.documentElement;
  const syncKeyboard = (): void => {
    const focused = document.activeElement;
    const editing = mq.matches && focused instanceof HTMLElement &&
      scroll.contains(focused) && focused.matches("textarea, input[type=text], input[type=number]");
    const visualHeight = viewport?.height ?? window.innerHeight;
    const contracted = (viewport?.scale ?? 1) === 1 &&
      (visualHeight < window.innerHeight - 100 || window.innerHeight < 500);
    const open = editing && contracted && !document.body.classList.contains("immersive") &&
      !document.fullscreenElement;
    document.body.classList.toggle("keyboard-editing", open);
    if (open) root.style.setProperty("--app-height", Math.round(visualHeight) + "px");
    else root.style.removeProperty("--app-height");
  };
  viewport?.addEventListener("resize", syncKeyboard);
  window.addEventListener("resize", syncKeyboard);
  document.addEventListener("focusin", syncKeyboard);
  document.addEventListener("focusout", () => queueMicrotask(syncKeyboard));
  document.addEventListener("fullscreenchange", syncKeyboard);
  document.body.classList.add("editor-chrome-ready");
  render();
}
