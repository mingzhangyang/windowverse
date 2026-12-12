import type { ShowConfig } from "../engine/config/showConfig";
import { sanitizeState, stateFromConfig, type EditorState } from "./editorState";

export interface LetterDraft {
  hash: string;
  kind: "reply" | "copy";
  base: ShowConfig;
  fallback?: EditorState;
}

export function isLetterDraftHash(hash: string): boolean {
  return /^#(reply|copy)=[a-f0-9]{32}$/.test(hash);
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
