import test from "node:test";
import assert from "node:assert/strict";
import { referenceReport, U13A_REFERENCE_SHA } from "../scripts/u13a-reference.mjs";

const fixed = {profile:"desktop-1080p",key:"midnight-gold-mixed-scroll",width:1920,height:1080,seed:172,timeMs:1500,quality:0};
function pair(frameA, frameB, exportA=100, exportB=100) {
  return {before:{...fixed,frameMs:{p95:frameA},exportPngMs:{p95:exportA}},
    after:{...fixed,frameMs:{p95:frameB},exportPngMs:{p95:exportB}},
    frameP95ChangePct:(frameB/frameA-1)*100,exportP95ChangePct:(exportB/exportA-1)*100};
}
test("two individually acceptable +8% changes exceed the fixed U13a budget",()=>{
  assert.equal(referenceReport([pair(100,108)]).reviewRequired,false);
  assert.equal(referenceReport([pair(108,116.64)]).reviewRequired,false);
  const cumulative=referenceReport([pair(100,116.64)]);
  assert.equal(cumulative.referenceSha,U13A_REFERENCE_SHA);
  assert.equal(cumulative.reviewRequired,true);
  assert.ok(Math.abs(cumulative.findings[0].frameP95ChangePct-16.64)<1e-9);
});
test("PNG export alone requires review; exact +10% does not",()=>{
  assert.equal(referenceReport([pair(100,110,100,110)]).reviewRequired,false);
  assert.equal(referenceReport([pair(100,100,100,111)]).reviewRequired,true);
});
test("missing, nonfinite or mismatched fixture/profile/quality measurements cannot pass",()=>{
  assert.throws(()=>referenceReport([]),/Missing/);
  assert.throws(()=>referenceReport([pair(0,100)]),/Incomparable/);
  for(const [key,value] of Object.entries({profile:"mobile-portrait",width:540,height:960,key:"other",seed:42,timeMs:1,quality:1})) {
    const row=pair(100,100);row.after[key]=value;
    assert.throws(()=>referenceReport([row]),/Incomparable/);
  }
});
