// Compile the actual engine, with independent guarded changes in a disposable experiment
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
      s = 'import {pilotPerspective} from ' + JSON.stringify(helper) + ';\n' + s;
      s = once(s, '    let bIndex = 0;', '    const pilot = pilotPerspective(theme) && !theme.silhouette;\n    let bIndex = 0;');
      // Per-frame perspective side faces (renderer.ts) replace the old flat
      // right-hand extrusion that was baked into the cached structure.
      s = once(s, '      const sideW = Math.min(bw * 0.18,', '      const sideW = pilot ? 0 : Math.min(bw * 0.18,');
      return { contents: s, loader: "ts", resolveDir: dirname(path) };
    });
    build.onLoad({filter: /[\\/]src[\\/]engine[\\/]renderer[\\/]renderer\.ts$/}, async ({path}) => {
      let s = await readFile(path, "utf8");
      s = 'import {pilotAssets, pilotPerspective, drawPilotStructure} from ' + JSON.stringify(helper) + ';\n' + s;
      // Side faces go under the cached fronts, in display-layer coordinates.
      // The pilot composites a stage-size (1×) structure: the supersampled
      // cache keeps a 1× copy (structureReflect) whenever it is larger.
      s = once(s, '    if (this.structureCache) this.blitStructure(ctx, this.structureCache, W, H);\n    // U8:',
        '    if (pilotPerspective(theme) && !theme.silhouette) drawPilotStructure(this, ctx, this.structureReflect ?? this.structureCache, city, geom, theme, W, H, layerTransform(effective, PARALLAX.display, W, H));\n    else if (this.structureCache) this.blitStructure(ctx, this.structureCache, W, H);\n    // U8:');
      // Mirror the same faces in the water, under the mirrored fronts.
      s = once(s, '        ctx.scale(1, -squash);\n        this.blitStructure(ctx, this.structureReflect ?? this.structureCache, W, H);',
        '        ctx.scale(1, -squash);\n        if (pilotPerspective(theme) && !theme.silhouette) drawPilotStructure(this, ctx, this.structureReflect ?? this.structureCache, city, geom, theme, W, H, layerTransform(cam, PARALLAX.display, W, H));\n        else this.blitStructure(ctx, this.structureReflect ?? this.structureCache, W, H);');
      // U14b: replace the whole procedural sky base, including the cloud
      // bake, not an overlay that pays for both paths. Both modes retain
      // exactly the same celestial, distant skyline and water passes.
      s = once(s, '    paintAtmosphericSky(s, city.seed, W, H, horizon, theme, art);',
        '    const pilot = pilotAssets(theme);\n    if (pilot) {\n      s.fillStyle = theme.sky.horizon;\n      s.fillRect(0, 0, W, H);\n      s.drawImage(pilot.sky, 0, 0, W, horizon);\n    } else paintAtmosphericSky(s, city.seed, W, H, horizon, theme, art);');
      return { contents: s, loader: "ts", resolveDir: dirname(path) };
    });
  }};
}
