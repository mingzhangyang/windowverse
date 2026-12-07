import test from "node:test";
import assert from "node:assert/strict";
import {sampleTextSeparation,compareTextSeparation} from "../scripts/u14f-text-separation.mjs";

const cam={zoom:1,panX:0,panY:0};
const geom={horizon:12,winGeom:new Map([
  ["tower:0:0",{x:4,y:4,w:3,h:3}], ["tower:0:1",{x:8,y:4,w:3,h:3}],
]),buildingRects:new Map([["tower",{x:2,top:2,w:10,h:10}]])};
const lit=new Map([["tower:0:0",{isText:true}],["tower:0:1",{isText:false}]]);
function sample(bg,center=180,ambient=250,camera=cam){
  const width=16,height=16,pixels=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const v=x>=2&&x<12&&y>=2&&y<12?bg:255;
    pixels.fill(v,(y*width+x)*4,(y*width+x)*4+3);
  }
  for(const [x0,y0,v] of [[4,4,center],[8,4,ambient]]){
    for(let y=y0;y<y0+3;y++)for(let x=x0;x<x0+3;x++)pixels.fill(v,(y*width+x)*4,(y*width+x)*4+3);
  }
  return sampleTextSeparation(pixels,width,height,geom,lit,camera);
}
test("unchanged center with brightened local facade fails (180/30 to 180/150)",()=>{
  const a=sample(30),b=sample(150);
  assert.equal(a.get("tower:0:0").center,b.get("tower:0:0").center);
  assert.ok(Math.abs(a.get("tower:0:0").separation-150)<1e-9);
  assert.ok(Math.abs(b.get("tower:0:0").separation-30)<1e-9);
  assert.equal(compareTextSeparation(a,b).ok,false);
});
test("unchanged and modestly graded facade passes; bright ambient pane and sky excluded",()=>{
  const a=sample(30),b=sample(35,180,255);
  assert.ok(Math.abs(a.get("tower:0:0").background-30)<1e-9);
  assert.equal(a.size,1);
  assert.equal(compareTextSeparation(a,a).ok,true);
  assert.equal(compareTextSeparation(a,b).ok,true);
});
test("one severely obscured pane cannot be averaged away",()=>{
  const a=new Map(Array.from({length:30},(_,i)=>[String(i),{separation:150}]));
  const b=new Map(a);b.set("0",{separation:30});
  const result=compareTextSeparation(a,b);
  assert.equal(result.p90Loss,0);assert.equal(result.ok,false);assert.equal(result.severe[0].key,"0");
});
test("distributed moderate losses fail the P90 bound",()=>{
  const a=new Map(Array.from({length:20},(_,i)=>[String(i),{separation:100}]));
  const b=new Map(a);for(let i=0;i<5;i++)b.set(String(i),{separation:84});
  const result=compareTextSeparation(a,b);
  assert.equal(result.severe.length,0);assert.equal(result.ok,false);
});
test("near-zero baseline has an absolute allowance instead of a divide-by-zero",()=>{
  assert.equal(compareTextSeparation(new Map([["a",{separation:0}]]),new Map([["a",{separation:-4}]])).ok,true);
});
test("empty wallpaper/firework is not a pass for missing text or unavailable background",()=>{
  const empty=new Map(),missing=new Map([["tower:0:0",null]]);
  assert.equal(compareTextSeparation(empty,empty).status,"no-text-panes");
  assert.equal(compareTextSeparation(empty,empty).ok,true);
  assert.equal(compareTextSeparation(empty,sample(30)).ok,false);
  assert.equal(compareTextSeparation(missing,missing).ok,false);
  assert.equal(compareTextSeparation(sample(30),sample(30,180,250,{zoom:1,panX:2,panY:0})).ok,false);
});
test("effective pan moves sampling onto the composited pane",()=>{
  const pixels=new Uint8ClampedArray(16*16*4).fill(30);
  for(let y=5;y<8;y++)for(let x=6;x<9;x++)pixels.fill(180,(y*16+x)*4,(y*16+x)*4+3);
  const result=sampleTextSeparation(pixels,16,16,geom,lit,{zoom:1,panX:2/(16*.6),panY:1/(16*.6)});
  assert.ok(Math.abs(result.get("tower:0:0").separation-150)<1e-9);
});
