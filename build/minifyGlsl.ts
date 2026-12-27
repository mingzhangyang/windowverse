import type { Plugin } from "vite";

/** The world renderer's shader sources (its lazy chunk has a 32 KiB gzip budget). */
const SHADERS = /\/engine\/renderer\/world\/(?:\w+\/)?(?:\w*[sS]haders|snow|rain|sparks)\.ts$/;

/** GLSL text without comments and layout. Line breaks stay: preprocessor
 *  lines need them, and compiler messages keep pointing somewhere. */
export function minifyGlsl(text: string): string {
  return text
    .replace(/\/\/[^\n]*/g, "")
    .replace(/[ \t]*\n\s*/g, "\n")
    .split("\n")
    .map((line) => line.startsWith("#") ? line : line.replace(/ +/g, " ").replace(/ ?([{}();,=*<>?]) ?/g, "$1"))
    .join("\n");
}

/** Apply `minifyGlsl` inside the template literals of a TypeScript module;
 *  code, `${…}` parts, strings and comments stay as written. */
export function minifyShaderModule(code: string): string {
  let out = "", i = 0;
  const until = (end: string, from: number) => { const k = code.indexOf(end, from); return k < 0 ? code.length : k + end.length; };
  const copy = (to: number) => { out += code.slice(i, to); i = to; };
  /** Code up to the closing brace of a `${…}` part, or the end of the file. */
  function script(nested: boolean): void {
    for (let depth = 0; i < code.length;) {
      const c = code[i]!;
      if (code.startsWith("//", i)) copy(until("\n", i));
      else if (code.startsWith("/*", i)) copy(until("*/", i + 2));
      else if (c === '"' || c === "'") {
        let k = i + 1;
        while (k < code.length && code[k] !== c) k += code[k] === "\\" ? 2 : 1;
        copy(k + 1);
      } else if (c === "`") template();
      else {
        if (c === "{") depth++;
        else if (c === "}" && depth-- === 0 && nested) return;
        copy(i + 1);
      }
    }
  }
  function template(): void {
    copy(i + 1);
    let text = "";
    while (i < code.length && code[i] !== "`") {
      if (!code.startsWith("${", i)) { text += code[i++]; continue; }
      out += minifyGlsl(text);
      text = "";
      copy(i + 2);
      script(true);
      copy(i + 1);
    }
    out += minifyGlsl(text);
    copy(i + 1);
  }
  script(false);
  return out;
}

/** Served and built alike, so the tests draw with the shaders that ship. */
export function minifyShaders(): Plugin {
  return {
    name: "skyletter-minify-glsl",
    enforce: "pre",
    transform(code, id) {
      return SHADERS.test(id.split("?")[0]!) ? { code: minifyShaderModule(code), map: null } : null;
    },
  };
}
