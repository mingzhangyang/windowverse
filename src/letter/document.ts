import { createDefaultShowConfig, LIMITS, validateShowConfig, validateShowConfigStructure, type Scene, type ShowConfig } from "../engine/config/showConfig";
import { isCityLayout } from "../engine/city/city";
import { segmentGraphemes } from "../engine/glyph/glyph";

export const MOODS = ["longing", "love", "birthday", "goodnight", "gratitude", "memorial"] as const;
export type Mood = typeof MOODS[number];

export interface Paragraph extends Scene {
  id: string;
  emphasis?: boolean;
  // Scene.durationMs is an explicit hold per displayed page, in show time.
}

/** Director "1" pages letters that are not all Latin, a few glyphs per
 * screen. Director "2" lets every letter ride in from the right, one strip
 * per paragraph. Director "3" does that only when a paragraph is too long for
 * one screen; otherwise each paragraph lights up whole, in the rhythm of the
 * letter's mood. New letters use "3"; a letter sent with "1" or "2" plays
 * exactly as it did when it was sent. */
export const DIRECTOR_VERSIONS = ["1", "2", "3"] as const;
export type DirectorVersion = typeof DIRECTOR_VERSIONS[number];
export const DIRECTOR_VERSION: DirectorVersion = "3";

interface Direction {
  version: 1;
  directorVersion: DirectorVersion;
  cityVersion: "1";
  mood: Mood;
  recipient?: string;
  overrides?: { enterMs?: number; holdMs?: number; exitMs?: number };
}

export interface Letter extends Direction, Pick<ShowConfig,
  "sender" | "keepsake" | "seed" | "theme" | "aspectRatio" | "lighting" | "typography" | "camera" |
  "weather" | "textColor" | "replyWindow" | "glyphSnapshots"> {
  cityId: string;
  textFit?: ShowConfig["city"]["textFit"];
  buildingCount: number;
  paragraphs: Paragraph[];
  loop: boolean;
  lowMotion: boolean;
}

export class UnsupportedLetterVersion extends Error {}

export function createLetter(texts: string[], seed: number, mood: Mood = "longing"): Letter {
  const { theme, aspectRatio, lighting, typography, camera, weather, city } = createDefaultShowConfig();
  return {
    version: 1, directorVersion: DIRECTOR_VERSION, cityVersion: "1", mood, seed, theme, aspectRatio,
    lighting, typography, camera, weather, cityId: city.layout, buildingCount: city.buildingCount,
    loop: false, lowMotion: false,
    paragraphs: texts.map((text, i) => ({ id: 'p' + (i + 1), text })),
  };
}

export function reorderParagraphs(letter: Letter, ids: string[]): Letter {
  const byId = new Map(letter.paragraphs.map(p => [p.id, p]));
  if (ids.length !== letter.paragraphs.length || new Set(ids).size !== ids.length || ids.some(id => !byId.has(id))) {
    throw new Error("expected a permutation of paragraph IDs");
  }
  return { ...letter, paragraphs: ids.map(id => byId.get(id)!) };
}

function checkDirection(letter: Letter): Direction {
  const { version, directorVersion, cityVersion, mood, recipient, overrides } = letter;
  if (version !== 1 || !DIRECTOR_VERSIONS.includes(directorVersion) || cityVersion !== "1") {
    throw new UnsupportedLetterVersion("unsupported letter, director or city version");
  }
  if (!MOODS.includes(mood) || (!isCityLayout(letter.cityId, letter.theme) && letter.cityId !== "auto") ||
      !Number.isSafeInteger(letter.seed) || !["16:9", "9:16", "4:5", "1:1"].includes(letter.aspectRatio)) {
    throw new Error("invalid letter direction");
  }
  if (recipient !== undefined && (typeof recipient !== "string" || recipient.length > LIMITS.senderLength || /[\r\n]/.test(recipient))) {
    throw new Error("invalid recipient");
  }
  if (overrides !== undefined && (!overrides || typeof overrides !== "object" || Array.isArray(overrides) ||
    Object.entries(overrides).some(([k, v]) => !["enterMs", "holdMs", "exitMs"].includes(k) ||
      !Number.isInteger(v) || v < 1 || v > LIMITS.phaseMs))) throw new Error("invalid letter timing");
  return { version, directorVersion, cityVersion, mood, recipient, overrides };
}

/** A v1-compatible projection. The old reader scrolls each paragraph. No
 * derived shots, generated pages or second copy of the message on the wire. */
function projectLetter(letter: Letter, validate: typeof validateShowConfig): ShowConfig & { skyLetter: Direction } {
  const skyLetter = checkDirection(letter);
  const ids = new Set<string>();
  if (!Array.isArray(letter.paragraphs) || !letter.paragraphs.length || letter.paragraphs.length > LIMITS.scenes) {
    throw new Error("invalid paragraph count");
  }
  const scenes = letter.paragraphs.map(({ id, text, emphasis, durationMs, enter, hold, exit }) => {
    if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id) || ids.has(id) ||
        typeof text !== "string" || !text.trim() || text.length > LIMITS.textLength ||
        (emphasis !== undefined && typeof emphasis !== "boolean")) throw new Error("invalid paragraph");
    ids.add(id);
    return { id, text, emphasis, durationMs, enter, hold, exit };
  });
  const base = createDefaultShowConfig();
  let title = letter.recipient || "";
  if (!title) for (const g of segmentGraphemes(scenes[0]!.text)) {
    if (title.length + g.length > LIMITS.titleLength) break;
    title += g;
  }
  const config = {
    ...base, skyLetter, scenes, title, seed: letter.seed, sender: letter.sender, keepsake: letter.keepsake, theme: letter.theme,
    city: { layout: letter.cityId, buildingCount: letter.buildingCount, ...(letter.textFit !== undefined ? { textFit: letter.textFit } : {}) },
    aspectRatio: letter.aspectRatio, lighting: letter.lighting, typography: letter.typography,
    weather: letter.weather, camera: letter.camera, textColor: letter.textColor,
    glyphSnapshots: letter.glyphSnapshots, replyWindow: letter.replyWindow,
    playback: { ...base.playback, mode: "scroll" as const, loop: letter.loop, lowMotion: letter.lowMotion },
  };
  const valid = validate(config);
  if (!valid.ok) throw new Error(valid.errors.join("; "));
  return config;
}

export function letterConfig(letter: Letter): ShowConfig & { skyLetter: Direction } {
  return projectLetter(letter, validateShowConfig);
}

/** Authoring only: validate structure with placeholder text, not playback. */
export function validateLetterDraft(letter: Letter): void {
  projectLetter(letter, validateShowConfigStructure);
}

/** Called after the normal bounded ShowConfig decoder. Never infer mood
 * from a historic preset or the #l= letter route. */
export function readLetter(config: ShowConfig): Letter | null {
  if (!("skyLetter" in config)) return null;
  const meta = config.skyLetter as Direction;
  if (!meta || typeof meta !== "object") throw new Error("invalid letter metadata");
  const { sender, keepsake, seed, theme, aspectRatio, lighting, typography, camera, weather,
    textColor, glyphSnapshots, replyWindow, city, playback } = config;
  const { version, directorVersion, cityVersion, mood, recipient, overrides } = meta;
  const letter: Letter = {
    version, directorVersion, cityVersion, mood, recipient, overrides,
    sender, keepsake, seed, theme, aspectRatio, lighting, typography, camera, weather, textColor, glyphSnapshots, replyWindow,
    cityId: city.layout, buildingCount: city.buildingCount, ...(city.textFit ? { textFit: city.textFit } : {}), paragraphs: config.scenes as Paragraph[],
    loop: playback.loop, lowMotion: playback.lowMotion ?? false,
  };
  letterConfig(letter);
  return letter;
}
