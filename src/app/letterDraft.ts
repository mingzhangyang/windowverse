import type { ShowConfig } from "../engine/config/showConfig";
import { sanitizeState, stateFromConfig, type EditorState } from "./editorState";

interface DraftRecord {
  revision: number;
  state: EditorState;
}

export interface LetterDraft {
  hash: string;
  kind: "reply" | "copy";
  base: ShowConfig;
  fallback?: DraftRecord | EditorState;
  revision?: number;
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

function readRecord(raw: unknown, base: EditorState): DraftRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Partial<DraftRecord> & Partial<EditorState>;
  // Old unversioned editor states remain readable, but cannot outrank a
  // revisioned save. Prefer the history backup if both are unversioned.
  const legacy = typeof record.text === "string";
  if (!legacy && (typeof record.revision !== "number" || !Number.isSafeInteger(record.revision) ||
      record.revision < 1 || typeof record.state?.text !== "string")) return null;
  const state = sanitizeState(legacy ? raw : record.state, base);
  return state && { revision: legacy ? 0 : record.revision!, state };
}

export function restoreLetterDraft(entry: LetterDraft): EditorState {
  const base = stateFromConfig(entry.base);
  let latest = readRecord(entry.fallback, base);
  try {
    const raw = sessionStorage.getItem(key(entry));
    const stored = raw && readRecord(JSON.parse(raw), base);
    // The source entry can retain an older backup after the forward entry
    // is truncated. Never let it override a newer successful storage save.
    if (stored && (!latest || stored.revision > latest.revision)) latest = stored;
  } catch { /* blocked storage or corrupt data */ }
  entry.revision = Math.max(entry.revision ?? 0, latest?.revision ?? 0);
  return latest?.state ?? base;
}

export function saveLetterDraft(entry: LetterDraft, state: EditorState): void {
  if (location.hash !== entry.hash) return;
  // Advance beyond the restored/last save even within the same millisecond.
  const revision = Math.max(Date.now(), (entry.revision ?? 0) + 1);
  entry.revision = revision;
  const record = { revision, state };
  try {
    sessionStorage.setItem(key(entry), JSON.stringify(record));
    if (!entry.fallback) return;
    delete entry.fallback;
  } catch {
    // Even with storage blocked the entry survives refresh and Back/Forward.
    entry.fallback = record;
  }
  history.replaceState({ letterDraft: entry }, "");
  // Mirror only the recovery data, not the source configuration. A marker
  // with no fallback also clears an earlier backup when storage recovers.
  try { letterNavigation()?.updateCurrentEntry({ state: { hash: entry.hash, fallback: entry.fallback } }); }
  catch { /* history.state still supports refresh and browser Forward */ }
}
