import type { ShowConfig } from "../engine/config/showConfig";
import { sanitizeState, stateFromConfig, type EditorState } from "./editorState";

export interface LetterDraft {
  hash: string;
  kind: "reply" | "copy";
  base: ShowConfig;
  fallback?: EditorState;
}

// Navigation API state is separate from history.state and can be read from
// the forward entry before a new push truncates it. Keep it tab-local.
interface DraftNavigation {
  currentEntry: { index: number } | null;
  entries(): { index: number; getState(): unknown }[];
  updateCurrentEntry(options: { state: unknown }): void;
}

export function letterNavigation(): DraftNavigation | undefined {
  return (window as Window & { navigation?: DraftNavigation }).navigation;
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
  const base = stateFromConfig(entry.base);
  if (entry.fallback) return sanitizeState(entry.fallback, base) ?? base;
  try {
    const raw = sessionStorage.getItem(key(entry));
    const state = raw && sanitizeState(JSON.parse(raw), base);
    if (state) return state;
  } catch { /* blocked storage or corrupt data */ }
  return base;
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
  // Mirror only the recovery data, not the source configuration. A marker
  // with no fallback also clears an earlier backup when storage recovers.
  try { letterNavigation()?.updateCurrentEntry({ state: { hash: entry.hash, fallback: entry.fallback } }); }
  catch { /* history.state still supports refresh and browser Forward */ }
}
