// Minimal Node fs typing for the M6 drift-pin tests and e2e download checks (the repo carries no
// @types/node; vitest itself runs the import at runtime).
declare module "node:fs" {
  export function readFileSync(path: URL | string, encoding: "utf8"): string;
  export function readFileSync(path: URL | string): Uint8Array;
}
