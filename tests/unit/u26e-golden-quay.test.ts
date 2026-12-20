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
  expect(lights.bytes[2051]).toBe(100);
  frame.lit.delete("255");
  expect(update()).toEqual([0,1]);
  expect(lights.bytes[1023]).toBe(0);
  frame.lit.clear();
  expect(update()).toEqual([2,3]);
  expect(update()).toEqual([0,0]);
  expect(lights.bytes.length).toBe(atlasWidth*3*4);
});

it("preserves dim rooms and prologue highlights without changing the text range",()=>{
  const lights=new Lights(new Map([["pane",0]]));
  const frame:FrameResult={lit:new Map(),ambientCount:0,textCount:0,totalWindows:1,maxTextBrightness:1,maxAmbientBrightness:1.38};
  function encode(brightness:number,isText=false){
    frame.lit.set("pane",{brightness,isText,color:"#fff0c8"});
    lights.update(frame);
    return lights.bytes[3]!;
  }
  expect([.01,.25,1,1.21,1.38,2].map(b=>encode(b))).toEqual([10,50,100,110,117,127]);
  expect(encode(.5,true)).toBe(192);
  expect(encode(1,true)).toBe(255);
  expect(encode(0)).toBe(0);
  expect(lights.end).toBe(1);
  expect(encode(0)).toBe(0);
  expect(lights.end).toBe(0);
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

it("keeps both bronze piers outside the message grid from 360p to 1440p",()=>{
  const cfg=createDefaultShowConfig();
  cfg.city.layout=GOLD_LAYOUT;
  for(const height of [360,720,1080,1440]) for(const size of [16,24,48]){
    cfg.typography.matrixSize=size;
    const city=cityForShow(cfg);
    const width=height*16/9;
    const geom=computeSceneGeometry(city,width,height,city.blueprint!.theme);
    const {instances}=district(city,geom,width,height);
    const towers=city.buildings.filter(b=>b.isDisplay);
    let count=0;
    for(let offset=0;offset<instances.length;offset+=stride){
      if(instances[offset+3]!==1) continue;
      const tower=towers[count++]!;
      const first=geom.winGeom.get(tower.id+":0:0")!;
      const last=geom.winGeom.get(tower.id+":0:"+(tower.windowCols-1))!;
      const left=(first.x-width/2)*720/height;
      const right=(last.x+last.w-width/2)*720/height;
      const west=offset+stride, east=west+stride;
      expect(instances[west+3]).toBe(9);
      expect(instances[east+3]).toBe(9);
      expect(instances[west]!+instances[west+4]!/2).toBeLessThanOrEqual(left);
      expect(instances[east]!-instances[east+4]!/2).toBeGreaterThanOrEqual(right);
    }
    expect(count).toBe(4);
  }
});

it("compiles each cost switch in after the version line and nowhere else", async () => {
  const shader = await import("../../experiments/u26e-golden-quay/shaders");
  expect(shader.withCosts(shader.solidFS, {})).toBe(shader.solidFS);
  const off = shader.withCosts(shader.finish, { water: false, bloom: false, rooms: true });
  const lines = off.split("\n");
  expect(lines.slice(0, 3)).toEqual(["#version 300 es", "#define NO_WATER", "#define NO_BLOOM"]);
  expect(off.slice(off.indexOf("precision"))).toBe(shader.finish.slice(shader.finish.indexOf("precision")));
  // Every switch has a branch in a shader it compiles into.
  for (const [key, src] of [["rooms", shader.solidFS], ["glass", shader.solidFS], ["water", shader.finish], ["bloom", shader.finish]] as const) {
    const name = shader.withCosts("x\n", { [key]: false }).split("\n")[1]!.slice(8);
    expect(src).toContain(name);
  }
});
