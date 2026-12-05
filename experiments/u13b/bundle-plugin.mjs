// Compile the actual engine, with guarded changes in a disposable experiment
// bundle. This avoids production bundle bytes and rendererVersion changes.
// Fail closed if the upstream insertion points move; never patch main files.
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const helper = fileURLToPath(new URL("./hybrid.mjs", import.meta.url));
function once(source, before, after) {
  if (source.split(before).length !== 2) throw Error("U13b insertion point changed: " + before.slice(0, 100));
  return source.replace(before, after);
}
export function hybridPlugin() {
  return { name: "u13b-hybrid-pilot", setup(build) {
    build.onLoad({filter: /[\\/]src[\\/]engine[\\/]renderer[\\/](renderer|architecturePainter)\.ts$/}, async ({path}) => {
      let s = await readFile(path, "utf8");
      if (path.endsWith("/renderer.ts") || path.endsWith("\\renderer.ts")) {
        s = 'import {pilotAssets, drawPilotSkyline, paintTile} from ' + JSON.stringify(helper) + ';\n' + s;
        s = once(s, '    // stars (seeded, deterministic; size is proportional to the frame)',
          '    const pilot = pilotAssets(theme);\n    if (pilot) s.drawImage(pilot.sky, 0, 0, W, horizon);\n    // stars (seeded, deterministic; size is proportional to the frame)');
        s = once(s, '    for (const b of planDistantSkyline(city.seed, W / H, art)) {',
          '    if (!pilot) for (const b of planDistantSkyline(city.seed, W / H, art)) {');
        s = once(s, '    s.fillRect(0, horizon, W, H - horizon);\n    return sc;',
          '    s.fillRect(0, horizon, W, H - horizon);\n    if (pilot) paintTile(s, pilot.water, 0, horizon, W, H - horizon, .65);\n    return sc;');
        s = once(s, '    if (this.staticCache) ctx.drawImage(this.staticCache, 0, 0);',
          '    if (this.staticCache) ctx.drawImage(this.staticCache, 0, 0);\n    const pilot = pilotAssets(theme);\n    if (pilot) drawPilotSkyline(ctx, pilot, W, H, horizon, effective, city.seed);');
        s = once(s, '    if (quality < 2) this.drawReflection(ctx, city, frame, geom, theme, quality, bloom, effective, timeMs, field);',
          '    if (quality < 2 && pilot) drawPilotSkyline(ctx, pilot, W, H, horizon, effective, city.seed, true, theme.water.squash, theme.water.reflectionAlpha / .5);\n    if (quality < 2) this.drawReflection(ctx, city, frame, geom, theme, quality, bloom, effective, timeMs, field);');
      } else {
        s = 'import {pilotAssets, paintTile, pilotCrown} from ' + JSON.stringify(helper) + ';\n' + s;
        s = once(s, '    let bIndex = 0;',
          '    const pilot = pilotAssets(theme);\n    const landmark = pilot ? pilotCrown(city, geom) : undefined;\n    let bIndex = 0;');
        s = once(s, '      // Rooftops read as dark architecture',
          '      if (pilot) paintTile(s, pilot.wall, bx, top, bw, bh, .60);\n      // Rooftops read as dark architecture');
        s = once(s, '      if (b.roof === "crown") {',
          '      if (pilot && b.id === landmark) {\n        const crownH = Math.min(bw * .48, 22 * scaleY, top * .8);\n        s.drawImage(pilot.crown, bx, top - crownH, bw, crownH);\n      } else if (b.roof === "crown") {');
      }
      return { contents: s, loader: "ts", resolveDir: dirname(path) };
    });
  }};
}
