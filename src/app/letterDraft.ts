import type { ShowConfig } from "../engine/config/showConfig";
import type { Letter } from "../letter/document";

interface DraftRecord {
  revision: number;
  state: unknown;
}

interface Draft {
  hash: string;
  fallback?: DraftRecord;
  revision?: number;
}
/** Written in the composer, starting from `letter`: the one received, or a
 *  reply before its first word. */
export interface ComposerDraft extends Draft { kind: "reply" | "copy"; letter: Letter }
/** 「编辑同款」 of a show from the classic editor, whose settings only that
 *  editor has. */
export interface ClassicDraft extends Draft { kind: "copy"; base: ShowConfig }
export type LetterDraft = ComposerDraft | ClassicDraft;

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

/** What the kept draft of `entry` says, if `read` can still make sense of it. */
export function restoreLetterDraft<T>(entry: LetterDraft, read: (state: unknown) => T | null): T | null {
  let latest: { revision: number; state: T } | undefined;
  const consider = (record?: Partial<DraftRecord> | null): void => {
    const revision = record?.revision;
    // The source entry can retain an older backup after the forward entry
    // is truncated. Never let it override a newer successful storage save.
    if (!Number.isSafeInteger(revision) || revision! <= (latest?.revision ?? 0)) return;
    const state = read(record!.state);
    if (state) latest = { revision: revision!, state };
  };
  try { consider(entry.fallback); } catch { /* written by another version */ }
  try { consider(JSON.parse(sessionStorage.getItem(key(entry))!)); } catch { /* blocked storage or corrupt data */ }
  entry.revision = Math.max(entry.revision ?? 0, latest?.revision ?? 0);
  return latest?.state ?? null;
}

export function saveLetterDraft(entry: LetterDraft, state: unknown): void {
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
