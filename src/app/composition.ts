import { LIMITS, type ShowConfig } from "../engine/config/showConfig";
import { BLUEPRINT_THEMES, isBlueprintLayout } from "../engine/city/city";
import { createLetter, validateLetterDraft, reorderParagraphs, DIRECTOR_VERSION, type Letter } from "../letter/document";
import { directLetter } from "../letter/director";
import { starterShowConfig } from "./editorState";

export const COMPOSITION_KEY = "skyletter.composition.v1";
export const panes = ["write", "city", "mood"] as const;
export interface Composition {
  letter: Letter;
  active: number;
  pane: typeof panes[number];
  expanded: boolean;
  // A painted theme temporarily uses skyline. Only the draft remembers why.
  resumeBlueprint?: true;
}

const layouts = new Map<Letter["theme"], string>(
  Object.entries(BLUEPRINT_THEMES).map(([layout, theme]) => [theme, layout]),
);
export function blueprintForTheme(theme: Letter["theme"]) {
  return layouts.get(theme);
}

export function followsBlueprint(draft: Composition): boolean {
  return isBlueprintLayout(draft.letter.cityId) || draft.resumeBlueprint === true;
}

export function chooseLayout(draft: Composition, layout = blueprintForTheme(draft.letter.theme)) {
  const { letter } = draft;
  if (layout === undefined) draft.resumeBlueprint = true;
  else delete draft.resumeBlueprint;
  letter.cityId = layout ?? "skyline";
  if (isBlueprintLayout(letter.cityId)) {
    letter.textFit = "1";
    letter.camera.track = "2";
  } else {
    delete letter.textFit;
    delete letter.camera.track;
  }
}

export function chooseTheme(draft: Composition, theme: Letter["theme"], blueprints: boolean) {
  if (draft.letter.theme === theme) return;
  draft.letter.theme = theme;
  if (followsBlueprint(draft)) chooseLayout(draft, blueprints ? undefined : "skyline");
}

export function compose(source?: Letter, blueprints = false): Composition {
  const letter = source ?? createLetter([""], starterShowConfig().seed);
  const draft: Composition = { letter, active: 0, pane: "write", expanded: !!source };
  if (!source && blueprints) chooseLayout(draft);
  return draft;
}

// Empty paragraphs and unfinished text are valid drafts. Check the structure
// against the wire schema without requiring the draft itself to be playable.
export function restoreComposition(raw: string): Composition {
  const draft: Composition = JSON.parse(raw);
  const { letter, active, pane, expanded } = draft;
  if (!Number.isInteger(active) || !letter.paragraphs[active] ||
      !panes.includes(pane) || typeof expanded !== "boolean" ||
      typeof letter.lowMotion !== "boolean") throw new Error("invalid draft");
  validateLetterDraft({ ...letter, paragraphs: letter.paragraphs.map(p => {
    if (typeof p.text !== "string") throw new Error("invalid paragraph");
    return { ...p, text: "A" };
  }) });
  if (letter.cityId !== "skyline" || blueprintForTheme(letter.theme) || draft.resumeBlueprint !== true) {
    delete draft.resumeBlueprint;
  }
  // A draft has not been sent, so it plays with the current director.
  draft.letter.directorVersion = DIRECTOR_VERSION;
  return draft;
}

export function moveParagraph(draft: Composition, by: -1 | 1): void {
  const ids = draft.letter.paragraphs.map(p => p.id);
  const to = draft.active + by;
  if (!ids[to]) return;
  ids.splice(to, 0, ...ids.splice(draft.active, 1));
  draft.letter = reorderParagraphs(draft.letter, ids);
  draft.active = to;
}

export function addParagraph(draft: Composition): void {
  const list = draft.letter.paragraphs;
  if (list.length >= LIMITS.scenes) return;
  let n = 1;
  while (list.some(p => p.id === "p" + n)) n++;
  list.splice(++draft.active, 0, { id: "p" + n, text: "" });
}

export function directedConfig(letter: Letter): ShowConfig | null {
  return directedPerformance(letter)?.config ?? null;
}

export function directedPerformance(letter: Letter) {
  try { return directLetter(letter); }
  catch { return null; }
}
