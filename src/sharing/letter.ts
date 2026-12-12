import { directLetter } from "../letter/director";
import { letterConfig, readLetter, type Letter } from "../letter/document";
import { decodeShowConfig } from "./codec/codec";
import { buildShareLinks, type DrawnGlyph } from "./share";

/** Old configs go straight to the engine. Only versioned author documents
 * opt into direction; route flags still exclusively control the envelope. */
export async function decodeSharedShow(encoded: string) {
  const wire = await decodeShowConfig(encoded);
  const letter = readLetter(wire);
  if (!letter) return { config: wire, letter: null, performance: null };
  const performance = directLetter(letter);
  return { config: performance.config, letter, performance };
}

export async function buildLetterLinks(
  letter: Letter, origin: string, pathname: string,
  source: Parameters<typeof buildShareLinks>[3], drawn?: DrawnGlyph,
) {
  const links = await buildShareLinks(letterConfig(letter), origin, pathname, source, drawn);
  // Poster/frame export must use the actual show, including any snapshot
  // omission. Never publish a document the current director can't play.
  const performance = directLetter({ ...letter, glyphSnapshots: links.config.glyphSnapshots });
  return { ...links, config: performance.config };
}
