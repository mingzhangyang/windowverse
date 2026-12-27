import assert from "node:assert/strict";
import { preset, initial, effects, filterFrame, shaderVariant } from "./u31a-core.mjs";
import { messagePanePairs, paneContrast } from "../../tests/e2e/paneContrast.ts";

const keys = Object.keys(effects);
for (let mask=0; mask<32; mask++) {
  const off = keys.filter((_,i)=>mask & (1<<i));
  const p = preset({...initial,off});
  assert.deepEqual(p,preset(JSON.parse(JSON.stringify(p))));
  const frame = {lit:new Map([["t",{isText:true}],["a",{isText:false}]])};
  const f = filterFrame(frame,p.off);
  assert.equal(f.lit.has("t"),!off.includes("text"));
  assert.equal(f.lit.has("a"),!off.includes("ambient"));
  assert.equal(frame.lit.size,2);
}
for (const bad of [{seed:0},{size:"9999x9999"},{bodyMs:NaN},{bodyMs:11852},
  {camera:"film"},{view:"constructor"},{weather:"toString"},{off:["bloom","bloom"]},
  {off:["bogus"]},{extra:1},{version:0}]) assert.throws(()=>preset({...initial,...bad}));
const msg = [0,1].map(col=>({buildingId:"b",row:0,col,brightness:1}));
const rects = new Map([["b:0:0",{x:0,y:0,w:1.7,h:1}],["b:0:1",{x:2.4,y:0,w:1.6,h:1}]]);
const missing = messagePanePairs(msg,rects);
assert.deepEqual(missing,[null]);
rects.get("b:0:0").w=1;
const good = messagePanePairs(msg,rects);
const im = {w:4,h:1,d:new Uint8ClampedArray(16).fill(255)};
im.d.fill(0,4,8);
assert.equal(paneContrast(im,[...good,...missing]).coverage,.5);
const src = "#version 300 es\nimage=mix(image,.7*decode(mirror.rgb),weight);\n";
const shader={finish:src,withCosts:(s,c)=>c.bloom===false?"NO_BLOOM\n"+s:s};
assert.equal(shaderVariant(src,shader,"final",[]),src);
assert.ok(shaderVariant(src,shader,"final",["bloom"]).includes("image=mix"));
assert.ok(!shaderVariant(src,shader,"final",["reflection"]).includes("image=mix"));
assert.throws(()=>shaderVariant("changed",{finish:"changed"},"final",["reflection"]));
console.log("U31a core OK");
