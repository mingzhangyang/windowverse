import { segmentGraphemes } from "../engine/glyph/glyph";

/** First line of the show text, truncated to `max` graphemes with an ellipsis. */
export function posterHeadline(text: string, max = 14): string {
  const firstLine = text.split(/\r?\n/)[0] ?? "";
  const parts = segmentGraphemes(firstLine);
  return parts.length > max ? parts.slice(0, max).join("") + "…" : firstLine;
}
