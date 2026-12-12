// U22c. Keep the source in its own history entry. A reply is built from
// public scenery fields only, including when the source has unknown extras.
import { isLayoutMode } from "../engine/city/city";
import type { ShowConfig } from "../engine/config/showConfig";
import { isAspectId, sanitizeState, starterShowConfig, stateFromConfig, type EditorState } from "./editorState";

type Kind = "reply" | "copy";
interface LetterDraft {
  hash: string;
  kind: Kind;
  base: ShowConfig;
  fallback?: EditorState;
}

export function replyBase(source: ShowConfig): ShowConfig {
  const { seed, theme, city, lighting, weather, textColor, aspectRatio } = source;
  const base = starterShowConfig("zh");
  // This empty editor base never goes to the renderer or codec. The first
  // valid input supplies both scenes and title through configFromState.
  return {
    ...base, title: "", scenes: [], seed, theme,
    city: { layout: isLayoutMode(city.layout) ? city.layout : "auto", buildingCount: city.buildingCount },
    lighting: { brightness: lighting.brightness, glow: lighting.glow, ambient: lighting.ambient },
    weather: { kind: weather.kind, intensity: weather.intensity },
    aspectRatio: isAspectId(aspectRatio) ? aspectRatio : base.aspectRatio,
    ...(textColor ? { textColor } : {}),
    ...(source.replyWindow === "east" ? {} : { replyWindow: "east" }),
  };
}

export function isLetterDraftHash(hash: string): boolean {
  return /^#(reply|copy)=[a-f0-9]{32}$/.test(hash);
}

export function openLetterDraft(kind: Kind, source: ShowConfig): void {
  // Back → reply again resumes the same draft. Another letter (or copy)
  // gets a separate slot, even if the two letters have identical text.
  const slots = history.state?.letterSlots ?? {};
  if (!slots[kind]) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    slots[kind] = `#${kind}=${id}`;
    history.replaceState({ letterSlots: slots }, "");
  }
  const entry: LetterDraft = {
    hash: slots[kind], kind, base: kind === "reply" ? replyBase(source) : source,
  };
  history.pushState({ letterDraft: entry }, "", entry.hash);
  location.reload();
}

export function currentLetterDraft(): LetterDraft | null {
  const entry = history.state?.letterDraft;
  return isLetterDraftHash(location.hash) && entry?.hash === location.hash ? entry : null;
}

function key(entry: LetterDraft): string {
  return "skyletter.letter.v1." + entry.hash;
}

export function restoreLetterDraft(entry: LetterDraft): EditorState {
  if (entry.fallback) return entry.fallback;
  try {
    const raw = sessionStorage.getItem(key(entry));
    const state = raw && sanitizeState(JSON.parse(raw));
    if (state) return state;
  } catch { /* blocked storage or corrupt data */ }
  return stateFromConfig(entry.base);
}

export function saveLetterDraft(entry: LetterDraft, state: EditorState): void {
  if (location.hash !== entry.hash) return;
  try {
    sessionStorage.setItem(key(entry), JSON.stringify(state));
    if (!entry.fallback) return;
    delete entry.fallback;
  } catch {
    // Even with storage blocked the entry survives refresh and Back/Forward.
    entry.fallback = state;
  }
  history.replaceState({ letterDraft: entry }, "");
}
