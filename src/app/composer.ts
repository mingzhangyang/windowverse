import { LIMITS, type ShowConfig } from "../engine/config/showConfig";
import { isBlueprintLayout, isCityLayout, GOLD_LAYOUT } from "../engine/city/city";
import { presentationFor } from "../engine/animation/presentation";
import { THEMES } from "../engine/themes/themes";
import { isLatinLetter, type ShowPerformance } from "../letter/director";
import { MOODS, type Letter } from "../letter/document";
import { ASPECT_PRESETS, scaleSpacing, starterShowConfig } from "./editorState";
import {
  addParagraph, blueprintForTheme, chooseLayout, chooseTheme, compose, COMPOSITION_KEY, directedPerformance,
  followsBlueprint, moveParagraph, panes, restoreComposition, type Composition,
} from "./composition";
import { getLang, localName, setLang, t } from "./i18n";
import { restoreLetterDraft, saveLetterDraft, type ComposerDraft } from "./letterDraft";
import covers from "virtual:skyletter-theme-covers";
import { composerTemplate } from "./composerTemplate";
import "./composer.css";

interface Options {
  source?: Letter;
  /** A reply to a received letter or a copy of it, kept in this tab. */
  letterDraft?: ComposerDraft;
  classicDraft: boolean;
  preview(config: ShowConfig, blank: boolean, show?: ShowPerformance): void;
  share(): void;
}

export function mountComposer({ source, letterDraft, classicDraft, preview, share }: Options) {
  const en = getLang() === "en";
  const tr = (zh: string, english: string) => en ? english : zh;
  const root = document.createElement("section");
  root.id = "composer";
  document.body.classList.add("composing");
  document.getElementById("app")!.append(root);
  const moodNames = en ? ["Longing", "Love", "Birthday", "Good night", "Gratitude", "In memory"]
    : ["想念", "告白", "生日", "晚安", "感谢", "纪念"];
  const rhythms = en ? ["Slow rise", "City finale", "Quick sparkle", "Long fade", "Light relay", "Still camera"]
    : ["渐亮 · 停顿", "全城回应", "轻快闪烁", "缓缓渐暗", "逐楼传递", "固定长镜头"];
  // A letter that rides past has no enter or exit of its own to describe.
  const rideRhythms = en ? ["Soft breathing", "Heartbeat, finale", "Twinkling", "Slow breathing", "Rolling light", "Still camera"]
    : ["轻轻呼吸", "心跳 · 全城回应", "星点闪烁", "缓慢呼吸", "逐楼起伏", "固定长镜头"];
  root.innerHTML = composerTemplate(en, tr);
  const el = (id: string) => root.querySelector<HTMLElement>("#" + id)!;
  const input = (id: string) => el(id) as HTMLInputElement;
  const button = (id: string) => el(id) as HTMLButtonElement;
  const select = (id: string) => el(id) as HTMLSelectElement;
  const text = el("letterText") as HTMLTextAreaElement;
  const nav = root.querySelector("nav")!;
  const desk = el("letterDesk");
  const classic = el("classicLink") as HTMLAnchorElement;
  classic.textContent = classicDraft && !source ? tr("继续经典草稿","Classic draft") : tr("经典编辑器","Classic editor");
  if (source) classic.href += location.hash;
  if (letterDraft) {
    if (letterDraft.kind === "reply") text.placeholder = tr("从另一扇窗，写一封回信","Write back from another window");
    const back = document.createElement("button");
    back.id = "backToReceived";
    back.textContent = document.getElementById("backToLetter")!.textContent;
    back.onclick = () => history.back();
    classic.replaceWith(back);
    el("saveIssue").textContent = document.getElementById("tabHint")!.textContent;
  }
  el("composeLang").onclick = () => {
    if (source || history.state?.composition) persist();
    setLang(en ? "zh" : "en");
    location.reload();
  };

  const phases = ["enter","hold","exit"] as const;
  for (const [id, original] of Object.entries({ weatherChoice:"weatherKind", layoutChoice:"layout", matrix:"glyphDetail", lens:"camera" })) {
    select(id).innerHTML = document.getElementById(original)!.innerHTML;
  }
  select("lens").options[0]!.text = tr("跟随情绪","Follow mood");
  for (const phase of phases) {
    const control = select(phase+"Choice");
    control.innerHTML = document.getElementById(phase+"Fx")!.innerHTML;
    control.add(new Option(tr("跟随情绪","Follow mood"), ""), 0);
  }
  const given = source ?? letterDraft?.letter;
  if (given && ![16, 24, 32].includes(given.typography.matrixSize)) {
    const size = String(given.typography.matrixSize);
    select("matrix").add(new Option(size + "×" + size, size));
  }
  for (const aspect of ASPECT_PRESETS) select("frameChoice").add(new Option(aspect.id, aspect.id));

  const query = new URLSearchParams(location.search);
  // New letters start in 鎏金水岸 and changing the theme changes the city
  // (docs/U30b.md). `?blueprints=0` shows the skyline they started in before.
  const blueprints = query.get("blueprints") !== "0";
  const follow = new Option(tr("跟随主题 · 天际线", "Follow theme · Skyline"), "follow");
  if (blueprints) select("layoutChoice").add(follow, 0);
  // The entry keeps its letter as it was: a copy is what gets edited.
  let draft = compose(given && structuredClone(given), blueprints);
  if (letterDraft) {
    draft.expanded = letterDraft.kind === "copy";
    draft = restoreLetterDraft(letterDraft, raw => restoreComposition(JSON.stringify(raw))) ?? draft;
  }
  let saved: Composition | undefined;
  let localRevision: string | null = null;
  let protect = false;
  const unavailable = tr("草稿未写入设备，请在离开前寄出。","Draft not saved on this device. Share before leaving.");
  const entry = history.state?.composition;
  try {
    const raw = given ? null : localStorage.getItem(COMPOSITION_KEY);
    if (raw !== null) {
      const stored = restoreComposition(raw) as Composition & { saveRevision?: unknown };
      saved = stored;
      if (typeof stored.saveRevision === "string") localRevision = stored.saveRevision;
    }
  } catch {
    protect = true;
    el("saveIssue").textContent = tr("无法读取草稿，保留原件。本次修改仅留在当前页面。","Draft unavailable. Original preserved. Changes stay on this page.");
  }
  if (entry?.hash === location.hash) {
    try {
      // A successful device save takes precedence over stale home history.
      // A history-only edit can win if the device still has its old baseline.
      draft = saved && entry.localBaseRevision !== localRevision ? saved : restoreComposition(entry.raw);
      saved = undefined;
    } catch { el("saveIssue").textContent = unavailable; }
  }
  const past: Composition[] = [], future: Composition[] = [];
  let folded = false;
  let timer: number | undefined;
  function persist() {
    if (letterDraft) return saveLetterDraft(letterDraft, draft);
    // Store a fresh write identity atomically with the draft, including when
    // the author returns to identical content after a history-only edit.
    const saveRevision = crypto.getRandomValues(new Uint32Array(4)).join("-");
    const raw = JSON.stringify({ ...draft, saveRevision });
    let localBaseRevision: string | null | undefined;
    if (!source && !protect) {
      try {
        localStorage.setItem(COMPOSITION_KEY, raw);
        localRevision = saveRevision;
      } catch {
        localBaseRevision = localRevision;
        el("saveIssue").textContent = unavailable;
      }
    }
    // The shared URL stays intact and edits belong to this history entry.
    // Record the device baseline only if this edit could not be saved there.
    try { history.replaceState({ composition: { hash: location.hash, raw, localBaseRevision } }, ""); }
    catch { if (source || protect || localBaseRevision !== undefined) el("saveIssue").textContent = unavailable; }
  }

  function performanceForDraft() {
    const invalid = root.querySelector<HTMLInputElement>("input:invalid");
    if (invalid) {
      el("letterIssue").textContent = invalid.validationMessage;
      return null;
    }
    const { paragraphs } = draft.letter;
    const empty = paragraphs.findIndex(p => !p.text.trim());
    const message = paragraphs.map(p => p.text).join("");
    const next = directedPerformance(draft.letter);
    showPace(next);
    el("letterIssue").textContent = next ? "" :
      empty !== -1 ? tr(`请填写第 ${empty+1} 段。`,`Complete paragraph ${empty+1}.`) :
      message.length > LIMITS.textLength ? t("textTooLong", { max: LIMITS.textLength, count: message.length }) :
      /<script|javascript:/i.test(message) ? t("textUnsafe") :
      tr("请检查城市设置和时长，每项为 1–60000 毫秒，全信最多 10 分钟。","Check city settings and timing (1–60000 ms each, 10 minutes total).");
    return next;
  }

  // A letter that rides in from the right takes its time from its length, so
  // the page-by-page controls would do nothing: say so instead. What still
  // works stays enabled: the hold effect, and the exit time of the love finale.
  function showPace(show: ShowPerformance | null) {
    const segments = show?.schedule.segments;
    const rides = !!segments && segments.every(segment => segment.kind === "scroll");
    const finale = rides && segments.some(segment => segment.exitMs > 0);
    for (const id of ["dwell", "enterChoice", "enterTime", "holdTime", "exitChoice", "exitTime"]) {
      const control = input(id);
      control.disabled = rides && !(finale && id === "exitTime");
      if (control.disabled) control.setAttribute("aria-describedby", "rideNote");
      else control.removeAttribute("aria-describedby");
    }
    const note = el("rideNote");
    note.hidden = !rides;
    note.textContent = !rides ? "" :
      (isLatinLetter(draft.letter) ? tr("英文信从右侧驶过，用时由长度决定。","This letter rides past, so its length sets the pace.") :
        tr("有段落一屏放不下，全信改为从右侧驶过，用时由长度决定。缩短段落可整句点亮。",
          "A paragraph is wider than the city, so the letter rides past and its length sets the pace. Shorten it to light up whole.")) +
      tr("“重点”只影响声音。"," Emphasis changes only the sound.");
    // Words in a window are only seen by a camera that starts out beside it.
    const cfg = show?.config;
    el("keepsakeNote").textContent = cfg && !(isBlueprintLayout(cfg.city.layout) && presentationFor(cfg) === "2")
      ? tr("这座城市看不到。请选前六座之一，布局不用改。","Not visible in this city. Choose one of the first six and keep its own layout.")
      : draft.letter.lowMotion ? tr("低动态模式没有拉远的开场，看不到这句话。","Not visible with reduced motion: the camera stays put.")
      : cfg && cfg.camera.mode !== "auto"
        ? tr("这个镜头不从窗前开始，看不到这句话。","Not visible with this camera: it does not start at a window.")
        : tr("开场拉远时，会在第一扇窗附近的房间里看到。","Seen in a room near the first window as the camera pulls away.");
    for (const [i, caption] of root.querySelectorAll<HTMLElement>("#moodChoices small").entries())
      caption.textContent = (rides ? rideRhythms : rhythms)[i]!;
  }

  let hasStage = false;
  // The landing fills the window. A tall one asks for a frame as tall as the
  // longest phones, or the outer towers would run off its sides. The query is
  // index.html's: the still behind the stage has the same framing.
  const tall = matchMedia("(max-aspect-ratio:1),(max-width:520px)");
  const land = (on: boolean) => document.documentElement.classList.toggle("landing", on);
  const blank = () => !draft.expanded && !text.value.trim();
  function previewBlank() {
    const { seed, theme, cityId, buildingCount, textFit, lighting, weather, camera } = draft.letter;
    const cfg = { ...starterShowConfig(), seed, theme, lighting, weather, camera: { ...camera }, city: { layout: cityId, buildingCount, textFit } };
    land(cityId === GOLD_LAYOUT);
    if (tall.matches && isBlueprintLayout(cityId)) cfg.aspectRatio = "6:13";
    preview(cfg, true);
  }
  function play() {
    clearTimeout(timer);
    if (blank()) {
      el("letterIssue").textContent = "";
      showPace(null);
      previewBlank();
      return;
    }
    const next = performanceForDraft();
    if (next) {
      hasStage = true;
      land(false);
      preview(next.config, false, next);
    } else if (!hasStage) previewBlank();
  }

  tall.addEventListener("change", () => { if (blank()) play(); });

  function updateTools() {
    const letter = draft.letter;
    follow.hidden = follow.disabled = !!blueprintForTheme(letter.theme);
    for (const option of Array.from(select("layoutChoice").options)) {
      if (isBlueprintLayout(option.value)) option.hidden = option.disabled = !isCityLayout(option.value, letter.theme);
    }
    const fixed = isBlueprintLayout(letter.cityId);
    input("buildings").disabled = fixed;
    if (fixed) {
      input("buildings").value = "";
      input("buildings").placeholder = t("fixedSkyline");
    }
    button("undoLetter").disabled = !past.length;
    button("redoLetter").disabled = !future.length;
    button("lightCity").disabled = !text.value.trim();
    const count = draft.letter.paragraphs.reduce((sum, p) => sum + p.text.length, 0);
    el("letterCount").textContent = count + "/" + LIMITS.textLength;
    el("resumeLetter").hidden = !saved || !!text.value;
    el("saveIssue").hidden = !!letterDraft && blank();
  }

  function render() {
    const { letter:l, active, pane, expanded } = draft;
    const p = l.paragraphs[active]!;
    document.body.classList.toggle("editing", expanded);
    root.classList.toggle("folded", folded);
    nav.hidden = el("editTools").hidden = !expanded || folded;
    el("unfoldDesk").hidden = !folded;
    el("startLine").hidden = expanded;
    el("paragraphTools").hidden = el("storyboard").hidden = !expanded;
    for (const name of panes) {
      el(name+"Tab").setAttribute("aria-pressed", String(name === pane));
      el(name+"Page").hidden = folded || name !== pane;
    }
    const index = select("paragraphIndex");
    index.replaceChildren(...l.paragraphs.map((item,i) => new Option(`${i+1} · ${item.text.slice(0,18)}`, String(i))));
    index.selectedIndex = active;
    button("moveUp").disabled = active === 0;
    button("moveDown").disabled = active === l.paragraphs.length-1;
    button("addParagraph").disabled = l.paragraphs.length >= LIMITS.scenes;
    button("removeParagraph").disabled = l.paragraphs.length === 1;
    if (text.value !== p.text) text.value = p.text;
    input("emphasis").checked = !!p.emphasis;
    input("reduced").checked = l.lowMotion;
    for (const phase of phases) {
      select(phase+"Choice").value = p[phase] ?? "";
      input(phase+"Time").value = String(l.overrides?.[`${phase}Ms`] ?? "");
    }
    for (const [id, value] of Object.entries({
      fromName:l.sender, toName:l.recipient, keepsake:l.keepsake, dwell:p.durationMs, frameChoice:l.aspectRatio,
      layoutChoice:blueprints && draft.resumeBlueprint ? follow.value : l.cityId,
      citySeed:l.seed, buildings:l.buildingCount, matrix:l.typography.matrixSize,
      lens:l.camera.mode === "pull-out" ? "slow-zoom-out" : l.camera.mode, weatherChoice:l.weather.kind, intensity:l.weather.intensity,
      brightness:l.lighting.brightness, ambient:l.lighting.ambient, ink:l.textColor ?? "#ffe9b0",
    })) (el(id) as HTMLInputElement | HTMLSelectElement).value = String(value ?? "");
    for (const button of root.querySelectorAll<HTMLButtonElement>(".tiles button")) {
      button.setAttribute("aria-pressed", String(button.value === l.theme || button.value === l.mood));
    }
    if (!blueprints || (expanded && !folded && pane === "city")) renderCovers();
    updateTools();
  }

  // Wait for the city picker before requesting experimental artwork. A
  // manual classic layout or Undo can change which set the picker needs.
  const coverImages = new Map<Letter["theme"], HTMLImageElement>();
  let showingWorld: boolean | undefined;
  function renderCovers() {
    const linked = blueprints && followsBlueprint(draft);
    if (linked === showingWorld) return;
    showingWorld = linked;
    for (const [theme, img] of coverImages) {
      img.src = linked && blueprintForTheme(theme)
        ? new URL(`./world-covers/${theme}.jpg`, import.meta.url).href : covers[theme];
    }
  }

  // Native typing must retain selection, IME state and the slider thumb.
  type Change = (letter: Letter, paragraph: Letter["paragraphs"][number]) => void;
  function change(fn: Change, typing = false) {
    // The previous home draft remains reachable via Undo after starting over.
    past.push(saved ?? structuredClone(draft));
    if (past.length > 60) past.shift();
    future.length = 0;
    fn(draft.letter, draft.letter.paragraphs[draft.active]!);
    saved = undefined;
    persist();
    if (typing) updateTools();
    else render();
    clearTimeout(timer);
    timer = window.setTimeout(play, typing ? 320 : 0);
  }
  function navigate() {
    render();
    persist();
    desk.scrollTop = 0;
  }
  function undo(from: Composition[], to: Composition[]) {
    const previous = from.pop();
    if (!previous) return;
    to.push(draft);
    draft = previous;
    draft.expanded = true;
    navigate();
    play();
  }
  el("undoLetter").onclick = () => undo(past, future);
  el("redoLetter").onclick = () => undo(future, past);
  el("resumeLetter").onclick = () => {
    if (!saved) return;
    draft = saved;
    saved = undefined;
    navigate();
    play();
  };
  for (const pane of panes) el(pane+"Tab").onclick = () => { draft.pane = pane; navigate(); };
  el("foldDesk").onclick = () => { folded = true; render(); el("unfoldDesk").focus(); };
  el("unfoldDesk").onclick = () => { folded = false; render(); el(draft.pane+"Tab").focus(); };
  el("replayLetter").onclick = play;
  el("sendLetter").onclick = () => { clearTimeout(timer); share(); };
  el("lightCity").onclick = () => {
    if (!performanceForDraft()) return;
    text.blur();
    draft.expanded = true;
    navigate();
    el("writeTab").focus({ preventScroll:true });
    play();
  };
  select("paragraphIndex").onchange = () => { draft.active = select("paragraphIndex").selectedIndex; navigate(); };
  el("moveUp").onclick = () => change(() => moveParagraph(draft,-1));
  el("moveDown").onclick = () => change(() => moveParagraph(draft,1));
  el("addParagraph").onclick = () => {
    change(() => addParagraph(draft));
    text.focus();
  };
  el("removeParagraph").onclick = () => change(l => {
    l.paragraphs.splice(draft.active,1);
    draft.active = Math.min(draft.active,l.paragraphs.length-1);
    delete l.glyphSnapshots;
  });

  let composing = false;
  function write() {
    if (composing || text.value === draft.letter.paragraphs[draft.active]!.text) return;
    change((l,p) => { p.text = text.value; delete l.glyphSnapshots; }, true);
    select("paragraphIndex").options[draft.active]!.text = `${draft.active+1} · ${text.value.slice(0,18)}`;
  }
  text.addEventListener("compositionstart", () => { composing = true; clearTimeout(timer); });
  text.addEventListener("compositionend", () => { composing = false; write(); });
  text.oninput = write;
  root.onkeydown = e => {
    if (composing || e.isComposing || !(e.ctrlKey || e.metaKey)) return;
    if (e.key === "Enter") {
      e.preventDefault();
      el(draft.expanded ? "sendLetter" : "lightCity").click();
    } else if (e.key.toLowerCase() === "z" && draft.expanded) {
      e.preventDefault();
      if (e.shiftKey) undo(future,past);
      else undo(past,future);
    }
  };
  for (const theme of THEMES) {
    const button = document.createElement("button");
    button.value = theme.id;
    const img = new Image(384,216);
    coverImages.set(theme.id, img);
    img.alt = "";
    button.append(img, localName(theme));
    button.onclick = () => change(() => chooseTheme(draft, theme.id, blueprints));
    el("cityChoices").append(button);
  }
  MOODS.forEach((mood,i) => {
    const button = document.createElement("button");
    button.value = mood;
    button.innerHTML = `${moodNames[i]}<small>${rhythms[i]}</small>`;
    button.onclick = () => change(l => { l.mood = mood; });
    el("moodChoices").append(button);
  });
  const controls: Record<string, Change> = {
    emphasis: (_,p) => { p.emphasis = input("emphasis").checked; },
    reduced: l => { l.lowMotion = input("reduced").checked; },
    fromName: l => { l.sender = input("fromName").value || undefined; },
    keepsake: l => { l.keepsake = input("keepsake").value.trim() || undefined; },
    toName: l => { l.recipient = input("toName").value || undefined; },
    frameChoice: l => { l.aspectRatio = select("frameChoice").value; },
    lens: l => { l.camera.mode = select("lens").value; },
    weatherChoice: l => { l.weather.kind = select("weatherChoice").value; },
    layoutChoice: () => {
      const layout = select("layoutChoice").value;
      chooseLayout(draft, layout === follow.value ? undefined : layout);
    },
    intensity: l => { l.weather.intensity = input("intensity").valueAsNumber; },
    brightness: l => { l.lighting.brightness = input("brightness").valueAsNumber; },
    ambient: l => { l.lighting.ambient = input("ambient").valueAsNumber; },
    ink: l => { l.textColor = input("ink").value; },
    matrix: l => {
      const size = Number(select("matrix").value);
      const type = l.typography;
      type.letterSpacing = scaleSpacing(type.letterSpacing, type.matrixSize, size);
      type.lineSpacing = scaleSpacing(type.lineSpacing, type.matrixSize, size);
      type.matrixSize = size;
      delete l.glyphSnapshots;
    },
    buildings: l => { l.buildingCount = input("buildings").valueAsNumber; },
    citySeed: l => { l.seed = input("citySeed").valueAsNumber; },
    dwell: (_,p) => { p.durationMs = input("dwell").valueAsNumber || undefined; },
  };
  for (const phase of phases) {
    controls[phase+"Choice"] = (_,p) => { p[phase] = select(phase+"Choice").value || undefined; };
    controls[phase+"Time"] = l => {
      const key = `${phase}Ms` as const;
      const value = input(phase+"Time").valueAsNumber;
      if (value) (l.overrides ??= {})[key] = value;
      else if (l.overrides) delete l.overrides[key];
    };
  }
  for (const [id, apply] of Object.entries(controls)) {
    const control = el(id) as HTMLInputElement | HTMLSelectElement;
    if (id === "citySeed" || id === "buildings") control.required = true;
    control.oninput = () => {
      if (control.validity.valid) change(apply, id !== "layoutChoice");
      else el("letterIssue").textContent = control.validationMessage;
    };
    if (control.type === "number") control.onblur = () => {
      if (!control.validity.valid) {
        render();
        el("letterIssue").textContent = tr("数值超出范围，已恢复上次设置。","Out of range. Previous setting restored.");
      }
    };
  }
  el("autoInk").onclick = () => change(l => { delete l.textColor; });

  const viewport = window.visualViewport;
  function fitKeyboard() {
    if (!viewport) return;
    root.parentElement!.style.setProperty("--visible-height", viewport.height+"px");
    root.parentElement!.style.setProperty("--visible-top", viewport.offsetTop+"px");
    if (desk.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block:"nearest" });
  }
  viewport?.addEventListener("resize", fitKeyboard);
  viewport?.addEventListener("scroll", fitKeyboard);
  fitKeyboard();
  render();
  function insets() {
    return !folded && matchMedia("(min-width:960px) and (min-height:541px)").matches
      ? { right: desk.offsetWidth + 40, bottom: 0 }
      : { right: 0, bottom: desk.offsetHeight + 16 };
  }
  return {
    play, performanceForDraft, insets,
    get blank() { return !text.value.trim(); },
    get letter() { return draft.letter; },
  };
}
