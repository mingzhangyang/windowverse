// Interface language: Chinese (source) or English.
//
// Choice order: the user's saved choice (localStorage) > the browser's
// preferred languages (any zh-* → Chinese, anything else → English).
// Recipients of a share link get their own browser's language: the link
// carries the show, never the sender's UI language.
//
// Static copy lives in index.html (Chinese) and is swapped through
// HTML_EN; copy built in TypeScript goes through t(). Without a DOM (unit
// tests, headless render scripts) the language is Chinese.

import { HTML_EN, MESSAGES, type MessageKey } from "./strings";

export type Lang = "zh" | "en";
export const LANG_KEY = "skyletter.lang";

/** Pick a language from a saved choice and navigator.languages. Pure. */
export function pickLang(saved: string | null | undefined, preferred: readonly string[]): Lang {
  if (saved === "zh" || saved === "en") return saved;
  for (const tag of preferred) {
    const l = tag.toLowerCase();
    if (l === "zh" || l.startsWith("zh-")) return "zh";
    if (l) return "en";
  }
  return "zh";
}

function detect(): Lang {
  const g = globalThis as { document?: Document; navigator?: Navigator; localStorage?: Storage };
  if (!g.document) return "zh";
  let saved: string | null = null;
  try { saved = g.localStorage?.getItem(LANG_KEY) ?? null; } catch { /* storage unavailable */ }
  const nav = g.navigator;
  const preferred = nav?.languages?.length ? nav.languages : nav?.language ? [nav.language] : [];
  return pickLang(saved, preferred);
}

let lang: Lang = detect();

export function getLang(): Lang {
  return lang;
}

/** Translate a message key, filling {name} placeholders. */
export function t(key: MessageKey, vars: Record<string, string | number> = {}): string {
  const text: string = MESSAGES[key][lang];
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** Pick the name field for the current language from a {nameZh, nameEn} record. */
export function localName(item: { nameZh: string; nameEn: string }): string {
  return lang === "en" ? item.nameEn : item.nameZh;
}

const ATTRS = ["aria-label", "title", "placeholder"] as const;
// Chinese originals, so switching back restores them exactly.
const textOrig = new WeakMap<Text, string>();
const attrOrig = new WeakMap<Element, Map<string, string>>();

/** Translate (or restore) the static Chinese copy under `root`. */
export function applyStaticCopy(root: ParentNode = document): void {
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const parent = n.parentElement?.tagName;
    if (parent === "SCRIPT" || parent === "STYLE" || parent === "TEXTAREA") continue;
    const zh = textOrig.get(n) ?? n.data;
    const key = zh.trim();
    const en = HTML_EN[key];
    if (en === undefined) continue;
    textOrig.set(n, zh);
    const next = lang === "en" ? zh.replace(key, en) : zh;
    if (n.data !== next) n.data = next;
  }
  const els = (root as Element).querySelectorAll?.(ATTRS.map((a) => `[${a}]`).join(",")) ?? [];
  for (const el of els) {
    for (const a of ATTRS) {
      const saved = attrOrig.get(el)?.get(a);
      const zh = saved ?? el.getAttribute(a);
      if (zh === null) continue;
      const en = HTML_EN[zh.trim()];
      if (en === undefined) continue;
      if (!attrOrig.has(el)) attrOrig.set(el, new Map());
      attrOrig.get(el)!.set(a, zh);
      el.setAttribute(a, lang === "en" ? en : zh);
    }
  }
}

/** Apply the current language to the document (html lang, title, static copy). */
export function applyLanguage(): void {
  document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  document.title = t("pageTitle");
  applyStaticCopy(document);
}

/** Switch language, remember the choice, and re-apply static copy. */
export function setLang(next: Lang): void {
  lang = next;
  try { localStorage.setItem(LANG_KEY, next); } catch { /* storage unavailable */ }
  applyLanguage();
}
