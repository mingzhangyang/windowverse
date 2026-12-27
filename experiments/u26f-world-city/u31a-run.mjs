import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { initial, effects } from "./u31a-core.mjs";

export async function compare(page,root,errors,bundle,{
  dir = "test-results/u31a", resolutions = ["540x960","640x1136","1080x1920"],
} = {}) {
  await mkdir(dir,{recursive:true});
  const go = async () => {
    await page.goto(root+"experiments/u26f-world-city/?u31a=1");
    await page.waitForFunction(()=>window.u31a || window.u31aError,null,{timeout:90000});
    assert.equal(await page.evaluate(()=>window.u31aError),undefined);
  };
  await go();
  const gpu = await page.evaluate(()=>{
    const gl = window.u31a.gl;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    return name;
  });
  const geometry = await page.evaluate(async()=>{
    const lab = await import("/experiments/u26f-world-city/u31a-geometry.mjs");
    return lab.geometry();
  });
  await writeFile(dir+"/geometry.json",JSON.stringify(geometry,null,2)+"\n");
  assert.equal(geometry[0].missing,24);
  assert.equal(geometry.at(-1).maxMissing,0);
  const rows = [];
  // Capture drawing buffers, never a CSS-scaled screenshot. Only compare
  // pixels across identical frame sizes. Atlas keeps its native dimensions.
  async function capture(name,changes) {
    const preset = {...initial,...changes};
    const {row,A,B,pair} = await page.evaluate(p=>{
      const {render,a,b} = window.u31a;
      const row = render(p);
      const sheet = document.createElement("canvas");
      sheet.width=a.width+b.width; sheet.height=Math.max(a.height,b.height);
      const ctx=sheet.getContext("2d");
      ctx.drawImage(a,0,0); ctx.drawImage(b,a.width,0);
      const png=c=>c.toDataURL().split(",")[1];
      return {row,A:png(a),B:png(b),pair:png(sheet)};
    },preset);
    for (const [suffix,data] of [["-A",A],["-B",B],["",pair]])
      await writeFile(dir+"/"+name+suffix+".png",Buffer.from(data,"base64"));
    rows.push({name,...row});
    if (!row.preset.off.length && row.preset.view==="final") assert.ok(A===B,"A/A drift: "+name);
    return {A,B,row};
  }
  const base = await capture("control",{});
  assert.equal(base.row.baseline.all.count,348,"U30c sample changed");
  assert.ok(base.row.baseline.wo?.count>0);
  for (const k of Object.keys(effects)) {
    const r = await capture("off-"+k,{off:[k]});
    assert.ok(base.A===r.A,"baseline drift: "+k);
    assert.equal(r.A===r.B,k==="weather","unexpected clear-scene delta: "+k);
    if (k!=="text") assert.equal(r.row.candidate.all.noSample,base.row.baseline.all.noSample);
  }
  const rain = await capture("rain-off",{weather:"rain",off:["weather"]});
  assert.ok(rain.A!==rain.B && rain.B===base.A,"rain isolation");
  for (const view of ["depth","atlas"]) {
    const r = await capture(view,{view});
    assert.ok(r.A===base.A && r.A!==r.B,view);
  }
  for (const size of resolutions) {
    await capture(size,{size});
    await capture(size+"-no-bloom",{size,off:["bloom"]});
  }
  const p = {camera:"fixed",weather:"rain",bodyMs:5500,off:["bloom","reflection"]};
  const before = await capture("combined",p);
  const saved = await page.locator("#json").inputValue();
  await go();
  await page.locator("#json").fill(saved);
  await page.locator("#load").click();
  const same = await page.evaluate(([a,b])=>window.u31a.a.toDataURL().split(",")[1]===a &&
    window.u31a.b.toDataURL().split(",")[1]===b,[before.A,before.B]);
  assert.ok(same,"reloaded preset differs");
  assert.deepEqual(errors,[]);
  const report = {browser:page.context().browser().version(),gpu,bundle,replay:same,rows};
  await writeFile(dir+"/report.json",JSON.stringify(report,null,2)+"\n");
  console.table(rows.map(r=>({name:r.name,...r.candidate?.all})));
  return report;
}
