// Compile the actual engine, with one guarded change in a disposable experiment
// bundle. This avoids production bundle bytes and rendererVersion changes.
// Fail closed if the upstream insertion point moves; never patch main files.
import { readFile } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
const helper = fileURLToPath(new URL("./hybrid.mjs", import.meta.url));
function once(source, before, after) {
  if (source.split(before).length !== 2) throw Error("U13b insertion point changed: " + before.slice(0, 100));
  return source.replace(before, after);
}
export function hybridPlugin() {
  return { name: "u13b-sky-pilot", setup(build) {
    build.onLoad({filter: /[\\/]src[\\/]engine[\\/]renderer[\\/]architecturePainter\.ts$/}, async ({path}) => {
      let s = await readFile(path, "utf8");
      s = 'import {pilotAssets, drawPilotSides} from ' + JSON.stringify(helper) + ';\n' + s;
      s = once(s, '    let bIndex = 0;',
        '    const pilot = pilotAssets(theme);\n    if (pilot && !theme.silhouette) drawPilotSides(s, city, geom, theme, W, H);\n    let bIndex = 0;');
      // The perspective side faces replace the old flat right-hand extrusion.
      s = once(s, '      const sideW = Math.min(bw * 0.18,', '      const sideW = pilot ? 0 : Math.min(bw * 0.18,');
      return { contents: s, loader: "ts", resolveDir: dirname(path) };
    });
    build.onLoad({filter: /[\\/]src[\\/]engine[\\/]renderer[\\/]renderer\.ts$/}, async ({path}) => {
      let s = await readFile(path, "utf8");
      s = 'import {pilotAssets} from ' + JSON.stringify(helper) + ';\n' + s;
      // Sky plate only: drawn into the cached static background, under the
      // procedural moon, stars, clouds, distant skyline and everything else.
      s = once(s, '    // stars (seeded, deterministic; size is proportional to the frame)',
        '    const pilot = pilotAssets(theme);\n    if (pilot) s.drawImage(pilot.sky, 0, 0, W, horizon);\n    // stars (seeded, deterministic; size is proportional to the frame)');
      return { contents: s, loader: "ts", resolveDir: dirname(path) };
    });
  }};
}
