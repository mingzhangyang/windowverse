// U30c. Read-only probes and temporary maps for one fixed letter. Never
// serialize the candidates: neither is an extra mode of director 3.
import { createLetter } from "../../src/letter/document";
import { directLetter } from "../../src/letter/director";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { blueprintFor } from "../../src/engine/city/blueprints";
import { planSchedule } from "../../src/engine/animation/schedule";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { snapshotToMatrix, type BrightnessMatrix } from "../../src/engine/glyph/glyph";
import { FacadeMapper } from "../../src/engine/mapping/mapper";
import { Camera } from "../../src/engine/renderer/world/camera";
import { MIN_SIDE } from "../../src/engine/renderer/world/pacer";
import { slidePage } from "../../src/engine/renderer/world/slide";
import { createTrack, scriptFrom, SHORE_TOP, SHORE_Z } from "../../src/engine/renderer/world/track";
import { buildWorld, paneRect, worldConfig } from "../../src/engine/renderer/world/world";

export const sample = "我想你了";
export const choices = ["line", "rows", "scroll"] as const;
export type Choice = typeof choices[number];
export const sizes = [[1080, 1920], [MIN_SIDE, MIN_SIDE * 16 / 9], [320, 568]] as const;

export function letter(aspect: string) {
  const doc = createLetter([sample], 20261129);
  doc.sender = "北";
  doc.aspectRatio = aspect;
  doc.cityId = GOLD_LAYOUT;
  doc.textFit = "1";
  doc.camera.track = "2";
  return directLetter(doc);
}

// Test the *unmodified* output planner. A line that fits the world stage
// alone would split when the player hands off to the portrait renderer.
export function capacity() {
  const wide = letter("16:9");
  const portrait = planSchedule({ ...wide.config, aspectRatio: "9:16" });
  return { wide: wide.schedule, portrait, selected: letter("9:16").schedule };
}

// Exact area average from 24×24 to 16×16 on a common 48×48 lattice.
// Keep the 24-matrix city's grid. A true 16-matrix city enlarges each
// window and loses the extra rows again.
function compact(src: BrightnessMatrix) {
  if (src.length !== 24 || src.some(r => r.length !== 24)) throw Error("Expected 24×24");
  return Array.from({ length: 16 }, (_, y) => Array.from({ length: 16 }, (_, x) => {
    let sum = 0;
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++)
      sum += src[(3 * y + j) >> 1]![(3 * x + i) >> 1]!;
    return sum / 9;
  }));
}

export async function prepare(choice: Choice) {
  // Borrow only the wide static show's single 13 s unit for the mockups.
  // The control follows the real 9:16 schedule even on the four-tower city.
  const show = letter(choice === "scroll" ? "9:16" : "16:9");
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(show.config), show.schedule);
  if (JSON.stringify(engine.schedule) !== JSON.stringify(show.schedule)) throw Error("Schedule drift");
  const city = engine.city!;
  const unit = engine.units[0]!;
  if (choice === "rows") {
    const glyphs = Array.from(sample, c => compact(snapshotToMatrix(engine.drawnGlyph(c)!.snapshot)));
    const columns = [0, 1].map(i => [...glyphs[i]!, Array(16).fill(0), ...glyphs[i + 2]!]);
    const map = new FacadeMapper().map(city, columns, { letterSpacing: 3 });
    if (map.fallback !== "none") throw Error(map.reason);
    unit.map = map;
  }
  const world = buildWorld(city);
  const track = createTrack(world, scriptFrom(engine, blueprintFor(GOLD_LAYOUT)));
  const duration = show.schedule.totalMs;
  const frame = (ms: number) => engine.frameAt(engine.openingMs + ms, slidePage).frame;
  return { choice, engine, world, track, duration, frame };
}

type Study = Awaited<ReturnType<typeof prepare>>;

// A pane-to-pane measurement, independent of the blur pass. Gold's text
// facades are parallel to the sensor. Probe both axes at their actual depth.
export function measure(study: Study, hz = 60) {
  const { engine, world, track, duration, frame } = study;
  const cam = new Camera();
  const planes = engine.city!.buildings.filter(b => b.isDisplay).map(b => world.facades.get(b.id)!);
  const metrics = sizes.map(([width, height]) => ({
    width, height, pitchX: Infinity, pitchY: Infinity, gapX: Infinity, gapY: Infinity,
    left: Infinity, right: Infinity, top: Infinity, bottom: Infinity, shore: Infinity,
  }));
  const cells = new Map([...world.indices.keys()].map(key => [key, paneRect(world, key)!]));
  const frames = Math.ceil(duration * hz / 1000);
  let visible = 0;
  for (let i = 0; i <= frames; i++) {
    const ms = Math.min(duration, i * 1000 / hz);
    const t = engine.openingMs + ms;
    const lights = frame(ms).lit;
    // Include moving entry panes and partial glyphs crossing streets, not
    // just the final placement. Exclude non-text room lights and the relay.
    const lit = [];
    for (const [key, light] of lights) if (light.isText && light.brightness > 0) {
      const cell = cells.get(key);
      if (!cell) throw Error("Missing pane " + key);
      lit.push(cell);
    }
    if (lit.length) visible++;
    for (const m of metrics) {
      const { width: w, height: h } = m;
      track(cam, w / h, t);
      const project = (x: number, y: number, z: number) => {
        const p = cam.project(x, y, z, w, h);
        if (!p) throw Error("Clipped plane");
        return p;
      };
      for (const f of planes) {
        const a = project(f.left, f.top, f.z);
        const b = project(f.left + f.pitchX, f.top - f.pitchY, f.z);
        const end = project(f.left + f.paneW, f.top - f.paneH, f.z);
        m.pitchX = Math.min(m.pitchX, b.x - a.x);
        m.pitchY = Math.min(m.pitchY, b.y - a.y);
        m.gapX = Math.min(m.gapX, b.x - end.x);
        m.gapY = Math.min(m.gapY, b.y - end.y);
      }
      const bank = project(cam.eye[0]!, SHORE_TOP, SHORE_Z).y;
      for (const r of lit) {
        const a = project(r.x0, r.y1, r.z), b = project(r.x1, r.y0, r.z);
        m.left = Math.min(m.left, a.x);
        m.top = Math.min(m.top, a.y);
        m.right = Math.min(m.right, w - b.x);
        m.bottom = Math.min(m.bottom, h - b.y);
        m.shore = Math.min(m.shore, bank - b.y);
      }
    }
  }
  if (!visible) throw Error("No text frames");
  return { choice: study.choice, duration, hz, samples: frames + 1, visible, metrics };
}
