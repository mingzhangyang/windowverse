import { rm, writeFile } from "node:fs/promises";

const PATHS = ["canvas", "webgl", "layers", "three", "webglQuay", "quay", "world"];

// Reusing a label replaces its artifact set, not just the files that happen
// to be produced. In particular, skipped/fallback paths must not retain an
// older still. The runner collects all stills before modifying any files.
export async function saveArtifacts(dir, label, report, stills) {
  const current = new Map(stills);
  for (const path of current.keys()) {
    if (!PATHS.includes(path)) throw Error(`unknown still path: ${path}`);
  }
  for (const path of PATHS) {
    const file = `${dir}/${label}-${path}.png`;
    if (current.has(path)) await writeFile(file, Buffer.from(current.get(path), "latin1"));
    else await rm(file, { force: true });
  }
  // Publish the report only after the still set has been reconciled.
  await writeFile(`${dir}/${label}.json`, JSON.stringify(report, null, 2) + "\n");
}
