// U22c. Keep the source in its own history entry. A reply is built from
// public scenery fields only, including when the source has unknown extras.
import { isLayoutMode } from "../engine/city/city";
import type { ShowConfig } from "../engine/config/showConfig";
import { isAspectId, starterShowConfig } from "./editorState";
import type { LetterDraft } from "./letterDraft";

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

export function openLetterDraft(kind: LetterDraft["kind"], source: ShowConfig): void {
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
