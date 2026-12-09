import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { DEPTH_PROFILES, depthHaze, distantHeight, paintCinematicDepth } from "../../src/engine/renderer/cinematography";
import { atmosphericHaze } from "../../src/engine/renderer/sceneGeometry";
import { ART_DIRECTION, planDistantSkyline, type DistantBuilding } from "../../src/engine/themes/artDirection";
import { THEMES } from "../../src/engine/themes/themes";
import type { Building } from "../../src/engine/city/city";

describe("U14a cinematic depth", () => {
  it("reserves a focal valley, retains eight profiles and bounds distant masses at all aspects", () => {
    expect(new Set(Object.values(DEPTH_PROFILES).map(v=>JSON.stringify(v))).size).toBe(8);
    for (const theme of THEMES) {
      const profile = DEPTH_PROFILES[theme.id];
      const center: DistantBuilding = { x: profile.focus - .025, width: .05, height: .2, roof: "flat", tier: 1, lamps: 0, detail: .5 };
      expect(distantHeight(center, profile, 16/9)).toBeLessThan(distantHeight({...center,x:0}, profile, 16/9));
      expect(distantHeight(center, profile, 9/16)).toBeLessThan(distantHeight(center, profile, 16/9));
      for (const aspect of [16/9,9/16,1,4/5]) for (const seed of [42,172,20261129]) {
        const plan = planDistantSkyline(seed, aspect, ART_DIRECTION[theme.id]);
        for (const b of plan) {
          const h = distantHeight(b, profile, aspect);
          expect(h).toBeGreaterThan(0);
          expect(h).toBeLessThanOrEqual(b.height*1.18+1e-9);
          expect(distantHeight(b, profile, aspect)).toBe(h);
        }
      }
    }
  });
  it("uses bounded monotonic haze, never on display towers and never if disabled", () => {
    for (const theme of THEMES) {
      const strength = ART_DIRECTION[theme.id].atmosphere;
      let prev = Infinity;
      for (let i=0; i<=100; i++) {
        const depth = i/100;
        const h = depthHaze(depth,strength);
        expect(h).toBeLessThanOrEqual(prev);
        expect(h).toBeGreaterThanOrEqual(0);
        expect(h).toBeLessThanOrEqual(strength*1.22+1e-9);
        expect(depthHaze(depth,0)).toBe(0);
        expect(atmosphericHaze({isDisplay:true,depth} as Building,theme)).toBe(0);
        prev=h;
      }
      expect(depthHaze(.25,strength)).toBeGreaterThan(depthHaze(.55,strength));
    }
  });
  it("bakes actual Canvas 2D pixels deterministically only into the distant region", () => {
    for (const theme of THEMES) for (const aspect of [16/9,9/16,1,4/5]) {
      const H=180,W=Math.round(H*aspect), horizon=H*(1-theme.water.band);
      const art=ART_DIRECTION[theme.id], plan=planDistantSkyline(42,W/H,art);
      const paint=()=>{
        const c=createCanvas(W,H),ctx=c.getContext("2d");
        paintCinematicDepth(ctx as unknown as CanvasRenderingContext2D,plan,W,H,horizon,theme,art);
        expect(ctx.getImageData(0,0,W,1).data.every(v=>v===0)).toBe(true);
        expect(ctx.getImageData(0,H-1,W,1).data.every(v=>v===0)).toBe(true);
        const data=ctx.getImageData(0,0,W,H).data;
        expect(data.some((v,i)=>i%4===3&&v>0)).toBe(true);
        return data;
      };
      const a=paint(),b=paint();
      expect(a.every((v,i)=>v===b[i])).toBe(true);
    }
  });
});
