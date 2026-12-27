// Minimal Node fs typing for the M6 drift-pin tests, e2e download checks and vite.config.ts (the repo carries no
// @types/node; vitest itself runs the import at runtime).
declare module "node:fs" {
  export function readFileSync(path: URL | string, encoding: "utf8"): string;
  export function readFileSync(path: URL | string): Uint8Array;
  export function existsSync(path: URL | string): boolean;
  export function readdirSync(path: string): string[];
  export function statSync(path: string): { size: number };
}
