import { expect, it } from "vitest";
import { Camera } from "../../experiments/u26e-golden-quay/camera";
import { Lights, atlasWidth, district, stride } from "../../experiments/u26e-golden-quay/district";
import { cityForShow } from "../../src/engine/animation/schedule";
import { GOLD_LAYOUT } from "../../src/engine/city/city";
import { createDefaultShowConfig } from "../../src/engine/config/showConfig";
import { computeSceneGeometry } from "../../src/engine/renderer/sceneGeometry";
import type { FrameResult } from "../../src/engine/renderer/renderer";

it("tracks sparse lamp changes, including blackouts across atlas row boundaries", () => {
  const lights = new Lights(new Map(Array.from({length:513},(_,i)=>[String(i),i])));
  const frame:FrameResult={lit:new Map(),ambientCount:0,textCount:0,totalWindows:513,maxTextBrightness:1,maxAmbientBrightness:1};
  const lamp={color:"#ee9900",brightness:1,isText:true};
  const update=()=>{
    lights.update(frame);
    return [lights.first,lights.end];
  };
  frame.lit.set("512",lamp);
  expect(update()).toEqual([2,3]);
  expect(Array.from(lights.bytes.slice(2048,2052))).toEqual([238,153,0,255]);
  expect(update()).toEqual([0,0]);
  frame.lit.set("512",{...lamp,isText:false});
  frame.lit.set("255",lamp);
  expect(update()).toEqual([0,3]);
  expect(lights.bytes[2051]).toBe(127);
  frame.lit.delete("255");
  expect(update()).toEqual([0,1]);
  expect(lights.bytes[1023]).toBe(0);
  frame.lit.clear();
  expect(update()).toEqual([2,3]);
  expect(update()).toEqual([0,0]);
  expect(lights.bytes.length).toBe(atlasWidth*3*4);
});

it("keeps geometry independent of window resolution and matches the fixed gate",()=>{
  const cfg=createDefaultShowConfig();
  cfg.city.layout=GOLD_LAYOUT;
  const build=(size:number)=>{
    cfg.typography.matrixSize=size;
    const city=cityForShow(cfg);
    return district(city,computeSceneGeometry(city,1280,720,city.blueprint!.theme),1280,720);
  };
  const a=build(16), b=build(48);
  expect(a.instances.length%stride).toBe(0);
  expect(a.instances.length).toBe(b.instances.length);
  expect(b.lights.indices.size).toBeGreaterThan(a.lights.indices.size*6);
  const cam=new Camera();
  cam.move("fixed",0,b.horizon,{radius:0,angle:0,altitude:0});
  const point=cam.project(245,110,0);
  expect(point.x).toBeCloseTo(245);
  expect(360-point.y).toBeCloseTo(b.horizon-110);
});
