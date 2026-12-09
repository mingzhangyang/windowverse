// U10: the editor and recipient chrome follow the show's theme.
//
// One accent per theme (gold, neon cyan, moon blue, winter cool white,
// harbor amber, noir silver) drives every accent in the UI — the Send
// button, active tabs and cards, focus rings, progress, the recipient's
// call to action — plus the backdrop the stage sits on, so the canvas edge
// melts into the page instead of meeting a different dark. Accents are
// chosen, not derived: each pair is checked for contrast (tests/unit/u10-polish).

import type { ThemeId } from "../engine/config/showConfig";
import { getTheme } from "../engine/themes/themes";

export interface ChromeAccent {
  /** accent for text, borders and fills on the dark chrome */
  accent: string;
  /** text on an accent fill */
  onAccent: string;
  /** hover state of an accent fill */
  hover: string;
}

export const CHROME_ACCENTS: Record<ThemeId, ChromeAccent> = {
  "midnight-gold": { accent: "#e5c38c", onAccent: "#241b10", hover: "#f0d2a2" },
  "neon-future": { accent: "#7ee8f2", onAccent: "#04232a", hover: "#a8f2f8" },
  "moonlit-city": { accent: "#c3cff0", onAccent: "#131a2c", hover: "#d8e0f6" },
  "winter-letter": { accent: "#d8e4f0", onAccent: "#15202c", hover: "#eaf0f7" },
  "harbor-lights": { accent: "#f0b878", onAccent: "#2a1906", hover: "#f6cb98" },
  "minimal-noir": { accent: "#e4e4e6", onAccent: "#141416", hover: "#f2f2f3" },
  "painted-night": { accent: "#f2b866", onAccent: "#2a1806", hover: "#f7cb8c" },
  "starry-night": { accent: "#f5d36a", onAccent: "#1c1a08", hover: "#f8e092" },
};

/** CSS custom properties for a theme's chrome. Unknown ids get the default. */
export function chromeVars(themeId: string | undefined): Record<string, string> {
  const theme = getTheme(themeId);
  const a = CHROME_ACCENTS[theme.id] ?? CHROME_ACCENTS["midnight-gold"];
  return {
    "--accent": a.accent,
    "--on-accent": a.onAccent,
    "--accent-hover": a.hover,
    "--accent-wash": `${a.accent}12`,
    // The stage backdrop: the theme's own horizon haze, very low, over the
    // page colour; the canvas pre-paints with the theme's sky.
    "--stage-glow": `rgba(${theme.haze.rgb},0.07)`,
    "--stage-sky": theme.sky.top,
  };
}

/** Apply a theme's chrome to the document (no-op without a DOM). */
export function applyChromeTheme(themeId: string | undefined, root?: HTMLElement): void {
  const el = root ?? (globalThis as { document?: Document }).document?.documentElement;
  if (!el) return;
  const theme = getTheme(themeId);
  if (el.dataset.chromeTheme === theme.id) return;
  for (const [k, v] of Object.entries(chromeVars(theme.id))) el.style.setProperty(k, v);
  el.dataset.chromeTheme = theme.id;
}
