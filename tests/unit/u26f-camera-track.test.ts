import { beforeAll, describe, expect, it } from "vitest";
import { Camera, NEAR } from "../../src/engine/renderer/world/camera";
import { ASPECTS, canvasSize, letterShow, type AspectId } from "../../experiments/u26f-world-city/show";
import { createTrack, scriptFrom, SHORE_TOP, type Script, type Track } from "../../src/engine/renderer/world/track";
import { buildWorld, nearBankZ, stride, worldConfig, type World } from "../../src/engine/renderer/world/world";
import { letterCameraAt } from "../../src/engine/renderer/camera";
import { CityLightEngineImpl } from "../../src/engine/engine";
import { MIDNIGHT_GOLD_V1 } from "../../src/engine/city/midnightGoldBlueprint";

const aspects = Object.keys(ASPECTS) as AspectId[];
let world: World, script: Script, track: Track, duration: number;

beforeAll(async () => {
  const engine = new CityLightEngineImpl(undefined, true);
  await engine.load(worldConfig(letterShow()));
  world = buildWorld(engine.city!);
  const read = scriptFrom(engine, MIDNIGHT_GOLD_V1);
  script = { ...read, text: [...read.text] };
  track = createTrack(world, script);
  duration = engine.durationMs;
});

const ndc = (cam: Camera, p: readonly number[]) => {
  const q = cam.project(p[0]!, p[1]!, p[2]!, 2, 2);
  return q && [q.x - 1, 1 - q.y] as const;
};

describe("U26f camera track", () => {
  it("reads the U28b letter: a 10 s opening, one pane, four characters, the blueprint limits", () => {
    expect(script.openingMs).toBe(10000);
    expect(script.contentMs).toBeGreaterThan(10000);
    expect(duration).toBe(script.openingMs + script.contentMs + 3000);
    expect(script.pane).toMatch(/^[\w-]+:\d+:\d+$/);
    expect([...script.text].length).toBeGreaterThan(100);
    // Each frame shape travels within its own blueprint shot, as in production.
    expect(script.limits.landscape).toEqual(MIDNIGHT_GOLD_V1.compositions.landscape.camera);
    expect(script.limits.portrait).toEqual(MIDNIGHT_GOLD_V1.compositions.portrait.camera);
    expect(script.limits.poster).toEqual(MIDNIGHT_GOLD_V1.poster.camera);
    expect(script.limits.portrait.maxPanX).toBeLessThan(script.limits.landscape.maxPanX);
    expect(track.focus).not.toBeNull();
  });

  it("centres the text, with room either side in every frame shape", () => {
    const cam = new Camera();
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      track(cam, w / h, script.openingMs);
      const xs = track.envelope.map((p) => ndc(cam, p)![0]);
      expect(Math.min(...xs) + Math.max(...xs), aspect).toBeCloseTo(0, 2);
      for (let ms = script.openingMs; ms < script.openingMs + script.contentMs; ms += 250) {
        track(cam, w / h, ms);
        const ys = track.envelope.map((p) => Math.abs(ndc(cam, p)![0]));
        expect(Math.max(...ys), `${aspect} ${ms}`).toBeLessThan(0.97);
      }
    }
  });

  it("keeps every text pane inside the frame and above the near shore while the letter plays", () => {
    const cam = new Camera();
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      for (let ms = script.openingMs; ms < script.openingMs + script.contentMs; ms += 100) {
        track(cam, w / h, ms);
        let bottom = Infinity;
        for (const p of track.envelope) {
          const q = ndc(cam, p)!;
          expect(Math.abs(q[0]), `${aspect} ${ms}`).toBeLessThan(1);
          expect(Math.abs(q[1]), `${aspect} ${ms}`).toBeLessThan(1);
          bottom = Math.min(bottom, q[1]);
        }
        const shore = ndc(cam, [cam.eye[0]!, SHORE_TOP, nearBankZ + 4])!;
        expect(bottom, `${aspect} ${ms}`).toBeGreaterThan(shore[1]);
      }
    }
  });

  it("follows the production track: the camera pans, pushes and rises, then holds", () => {
    const pose = (ms: number) => track.poseAt(16 / 9, ms);
    const start = pose(script.openingMs), end = pose(script.openingMs + script.contentMs - 1);
    const t = letterCameraAt(1, script.limits.landscape, false);
    expect(t.zoom).toBeGreaterThan(1);
    expect(end.z).toBeLessThan(start.z); // pushed in
    expect(end.y).toBeGreaterThan(start.y); // risen
    expect(end.x).not.toBeCloseTo(start.x, 1); // trucked along the bank
    expect(start.pitch).toBe(0);
    expect(end.pitch).toBe(0);
  });

  it("dollies along the ray through the opening pane, which stays put on screen", () => {
    const cam = new Camera();
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      const at = (ms: number) => ndc(track(cam, w / h, ms), track.focus!)!;
      const landed = at(script.openingMs), closed = at(script.openingMs + script.contentMs);
      for (let ms = 0; ms < script.openingMs; ms += 250) {
        const q = at(ms);
        expect(q[0]).toBeCloseTo(landed[0], 4);
        expect(q[1]).toBeCloseTo(landed[1], 4);
      }
      for (let ms = script.openingMs + script.contentMs; ms <= duration; ms += 250) {
        const q = at(ms);
        expect(q[0]).toBeCloseTo(closed[0], 4);
        expect(q[1]).toBeCloseTo(closed[1], 4);
      }
      expect(track.poseAt(w / h, 0).zoom).toBeCloseTo(18, 6);
      expect(track.poseAt(w / h, duration).zoom).toBeCloseTo(18, 6);
    }
  });

  it("never puts the eye or the near plane inside the city, and crosses the promenade high", () => {
    const boxes: number[][] = [];
    for (let i = 0; i < world.instances.length; i += stride) boxes.push([...world.instances.slice(i, i + 8)]);
    const cam = new Camera();
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      for (let ms = 0; ms <= duration; ms += 100) {
        track(cam, w / h, ms);
        const [x, y, z] = cam.eye;
        for (const [bx, by, bz, , bw, bh, bd] of boxes) {
          const inside = Math.abs(x! - bx!) < bw! / 2 + NEAR && Math.abs(y! - by!) < bh! / 2 + NEAR && Math.abs(z! - bz!) < bd! / 2 + NEAR;
          expect(inside, `${aspect} ${ms}`).toBe(false);
        }
        if (Math.abs(z! - nearBankZ) < 60) expect(y).toBeGreaterThan(SHORE_TOP + NEAR);
      }
    }
  });

  it("moves smoothly through every phase boundary", () => {
    const step = 1000 / 60;
    const ends = [0, script.openingMs, script.openingMs + script.contentMs, duration];
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      const at = (ms: number) => track.poseAt(w / h, ms);
      for (const edge of ends.slice(1, -1)) {
        const a = at(edge - step), b = at(edge), c = at(edge + step);
        for (const k of ["x", "y", "z", "shift"] as const) {
          expect(Math.abs(b[k] - a[k]), `${aspect} ${edge} ${k}`).toBeLessThan(2);
          expect(Math.abs(c[k] - b[k]), `${aspect} ${edge} ${k}`).toBeLessThan(2);
        }
      }
    }
  });

  it("is a pure function of time: seeking equals playing", () => {
    const a = new Camera(), b = new Camera();
    for (let ms = 0; ms <= duration; ms += 37) track(a, 16 / 9, ms);
    track(a, 16 / 9, 12345);
    track(b, 16 / 9, 12345);
    expect([...a.eye, ...a.basis, ...a.focal, ...a.shift]).toEqual([...b.eye, ...b.basis, ...b.focal, ...b.shift]);
  });

  it("holds the fixed frame under reduced motion, as production does", () => {
    const calm = createTrack(world, { ...script, reduced: true });
    for (const aspect of aspects) {
      const [w, h] = canvasSize(aspect);
      const fixed = new Camera().move(world, w / h, "fixed", 0);
      for (let ms = 0; ms <= duration; ms += 500) {
        const cam = calm(new Camera(), w / h, ms);
        // The fixed frame, moved along the bank to centre the text.
        expect(cam.eye[0]! - fixed.eye[0]!).toBeCloseTo(calm.centre - world.cx, 3);
        for (let i = 1; i < 3; i++) expect(cam.eye[i]).toBeCloseTo(fixed.eye[i]!, 3);
        expect(cam.shift[1]).toBeCloseTo(fixed.shift[1]!, 5);
        expect(cam.focal[0]).toBeCloseTo(fixed.focal[0]!, 6);
      }
    }
  });

  it("returns a loop to its entry pose before the content wraps", () => {
    const loop = createTrack(world, { ...script, loop: true });
    const entry = loop.poseAt(16 / 9, script.openingMs);
    const wrap = loop.poseAt(16 / 9, script.openingMs + script.contentMs - 1);
    for (const k of ["x", "y", "z"] as const) expect(wrap[k]).toBeCloseTo(entry[k], 3);
    expect(loop.poseAt(16 / 9, script.openingMs + script.contentMs + 50).phase).toBe("letter");
  });
});

describe("U26f portrait pagination", () => {
  it.each([false, true])("keeps both directed pages on screen (low motion %s)", async (low) => {
    const cfg = letterShow("9:16", low);
    expect(cfg.scenes.map(s => s.text)).toEqual(["我想", "你了"]);
    const player = new CityLightEngineImpl(undefined, true);
    const stage = new CityLightEngineImpl(undefined, true);
    try {
      await player.load(cfg);
      await stage.load(worldConfig(cfg), player.schedule!);
      expect(stage.schedule).toEqual(player.schedule);
      const shot = createTrack(buildWorld(stage.city!), scriptFrom(stage, MIDNIGHT_GOLD_V1));
      const cam = new Camera();
      for (const page of player.schedule!.segments) {
        const start = player.openingMs + page.startMs;
        expect(stage.transportAt(start)?.unit?.text).toBe(page.text);
        expect(stage.transportAt(player.openingMs + page.endMs - 1)?.unit?.text).toBe(page.text);
        for (let ms = start; ms < player.openingMs + page.endMs; ms += 100) {
          shot(cam, 9 / 16, ms);
          for (const point of shot.envelope) expect(Math.abs(ndc(cam, point)![0])).toBeLessThan(0.9);
        }
      }
    } finally { stage.destroy(); player.destroy(); }
  });

  it("keeps each scroll boundary even when the world facade is wider", async () => {
    const cfg = letterShow("9:16");
    cfg.playback.mode = "scroll";
    const player = new CityLightEngineImpl(undefined, true);
    const stage = new CityLightEngineImpl(undefined, true);
    try {
      await player.load(cfg);
      await stage.load(worldConfig(cfg), player.schedule!);
      expect(stage.units[0]!.scrollFacadeLen).toBeGreaterThan(player.units[0]!.scrollFacadeLen!);
      expect(stage.schedule).toEqual(player.schedule);
    } finally { stage.destroy(); player.destroy(); }
  });
});
