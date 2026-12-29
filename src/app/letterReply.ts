// U22c. Keep the source in its own history entry. A reply is built from
// public scenery fields only, including when the source has unknown extras.
import { isCityLayout } from "../engine/city/city";
import type { ShowConfig } from "../engine/config/showConfig";
import { createLetter, type Letter } from "../letter/document";
import { chooseLayout, compose } from "./composition";
import { isAspectId } from "./editorState";
import { letterNavigation, type LetterDraft } from "./letterDraft";
import { t } from "./i18n";

/** A new, unwritten letter in the city of the one received. */
export function replyLetter(source: ShowConfig): Letter {
  const { seed, theme, city, lighting, weather, textColor, aspectRatio } = source;
  const letter = createLetter([""], seed);
  const draft = compose({
    ...letter, theme, buildingCount: city.buildingCount,
    lighting: { brightness: lighting.brightness, glow: lighting.glow, ambient: lighting.ambient },
    weather: { kind: weather.kind, intensity: weather.intensity },
    aspectRatio: isAspectId(aspectRatio) ? aspectRatio : letter.aspectRatio,
    ...(textColor ? { textColor } : {}),
    ...(source.replyWindow === "east" ? {} : { replyWindow: "east" as const }),
  });
  chooseLayout(draft, isCityLayout(city.layout, theme) ? city.layout : "auto");
  return draft.letter;
}

const withoutKeepsake = <T extends { keepsake?: string }>(from: T): T => {
  const { keepsake: _, ...rest } = from;
  return rest as T;
};

/** Leave `source` for a reply to it or a copy of it. `letter` is what its
 *  author wrote, unless it is a show from the classic editor. */
export function openLetterDraft(kind: LetterDraft["kind"], source: ShowConfig, letter: Letter | null): void {
  // What the author hid in a window is for whoever finds it in that letter.
  source = withoutKeepsake(source);
  letter = letter && withoutKeepsake(letter);
  // Back → reply again resumes the same draft. Another letter (or copy)
  // gets a separate slot, even if the two letters have identical text.
  const sourceState = history.state ?? {};
  const slots: Partial<Record<LetterDraft["kind"], string>> = { ...sourceState.letterSlots };
  const fallbacks: Partial<Record<LetterDraft["kind"], LetterDraft["fallback"]>> = { ...sourceState.letterFallbacks };
  // Before pushState removes the forward entry, retain its most recent
  // fallback in the source entry, even when opening the other draft kind.
  const nav = letterNavigation();
  const next = nav?.entries().find(e => e.index === (nav.currentEntry?.index ?? -2) + 1);
  const saved = next?.getState() as Pick<LetterDraft, "hash" | "fallback"> | undefined;
  if (saved?.hash) {
    for (const previous of ["reply", "copy"] as const) {
      if (slots[previous] !== saved.hash) continue;
      if (saved.fallback) fallbacks[previous] = saved.fallback;
      else delete fallbacks[previous];
    }
  } else if (!nav && (slots.reply || slots.copy) && !window.confirm(t("draftHistoryWarning"))) {
    // Older browsers cannot inspect the forward entry. Cancel leaves it
    // intact so the user can resume via the browser's Forward command.
    return;
  }
  if (!slots[kind]) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    slots[kind] = `#${kind}=${id}`;
  }
  history.replaceState({ ...sourceState, letterSlots: slots, letterFallbacks: fallbacks }, "");
  const entry: LetterDraft = {
    hash: slots[kind]!, ...(kind === "reply" ? { kind, letter: replyLetter(source) } : letter ? { kind, letter } : { kind, base: source }),
    ...(fallbacks[kind] ? { fallback: fallbacks[kind] } : {}),
  };
  history.pushState({ letterDraft: entry }, "", entry.hash);
  location.reload();
}
