// Reproduce U13a pixels with the pinned U12 worktree, same canvas backend
// and frozen glyph snapshots. Future PRs can compare against their base ref.
import { build } from "esbuild";
import { createCanvas } from "@napi-rs/canvas";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, cpSync, symlinkSync, existsSync, readFileSync } from "node:fs";
import { tmpdir, cpus, platform, arch, totalmem } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CASES, U12_SHA, configFor, timeFor } from "./u13a-cases.mjs";
import { benchmarkPair } from "./u13a-perf.mjs";
import { U13A_REFERENCE_SHA, referenceReport } from "./u13a-reference.mjs";
import { strongAlphaSupportChanged } from "./u14c-structure-support.mjs";
import { sampleTextSeparation, compareTextSeparation } from "./u14f-text-separation.mjs";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const output=join(root,"test-results","u13a-golden");
const arg = name => {const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1];};
const baseRef=arg("--baseline")??U12_SHA;
const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8"}).trim();
const baseSha=git("rev-parse",baseRef+"^{commit}");
const headSha=git("rev-parse","HEAD");
const tmp=mkdtempSync(join(tmpdir(),"skyletter-u13a-"));
const baseRoot=join(tmp,"base");
const referenceRoot=join(tmp,"reference");
// The final U14 review compares against the actual pre-U14 main, not the performance reference.
const U14_ENTRY_SHA="c8217c6c3463b149cffb0b0169eff999f55abea9";
const u14Root=join(tmp,"u14-entry");
mkdirSync(output,{recursive:true});
const entry = 'export {CityLightEngineImpl} from "./src/engine/engine.ts";\n'+
 'export {createDefaultShowConfig} from "./src/engine/config/showConfig.ts";\n'+
 'export {setCanvasFactory} from "./src/engine/renderer/canvasFactory.ts";\n'+
 'export {renderFrameExportCanvas} from "./src/app/frameExport.ts";';
const bundle = async (source, outfile, platform) => {
  await build({stdin:{contents:entry,resolveDir:source,sourcefile:"u13a-entry.ts",loader:"ts"},bundle:true,format:"esm",platform,target:"es2022",outfile});
};
const digest = data => createHash("sha256").update(data).digest("hex");
const jsonHash = obj => digest(JSON.stringify(obj));
const png = (path,canvas) => writeFileSync(path,canvas.toBuffer("image/png"));
const raw = canvas => canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
async function draw(runtime,cfg,shot,time,inspectLighting=false,inspectText=false,inspectFirework=false) {
  const canvas=createCanvas(shot.width,shot.height);
  const engine=new runtime.CityLightEngineImpl(canvas);
  try {
    const started=performance.now();
    await engine.load(cfg);
    engine.quality.level=0;
    const resolved=timeFor(engine,shot);
    const t=time??resolved;
    engine.renderAt(t);
    const frame=engine.lastFrame;
    if (!frame) throw Error("No frame for "+shot.key);
    // Use an unrelated seek between repeats, not just a repeated cached draw.
    const pixels=raw(canvas);
    const firstFrameMs=performance.now()-started;
    const hash=digest(pixels);
    const renderer=engine.renderer;
    const skyCache=renderer.staticCache, buildingCache=renderer.structureCache;
    const staticBuilds=renderer.stats.staticBuilds, structureBuilds=renderer.stats.structureBuilds;
    const layers=inspectLighting?{skyHash:digest(raw(skyCache)),structurePixels:raw(buildingCache)}:null;
    engine.renderAt(Math.max(0,t-311));
    engine.renderAt(t);
    if(digest(raw(canvas))!==hash) throw Error("Seek is not deterministic: "+shot.key);
    const geom=engine.renderer.geom;
    const camera=renderer.lastCameraClamp;
    const active=renderer.textBounds(frame);
    // Verify the effective display transform, not only the request.
    let safeCamera=true;
    if(active){
      const cam=camera?.effective??engine.cameraAtTime(t);
      const s=1+(cam.zoom-1)*.6,tx=cam.panX*shot.width*.6,ty=cam.panY*shot.height*.6;
      const x=v=>shot.width/2+(v-shot.width/2)*s+tx;
      const y=v=>geom.horizon+(v-geom.horizon)*s+ty;
      safeCamera=x(active.minX)>=-.05&&x(active.maxX)<=shot.width+.05&&y(active.minY)>=-.05&&y(active.maxY)<=shot.height+.05;
    }
    // Sample actual composited text centers at the effective display transform.
    // This is a visibility guard, not a substitute for human contrast review.
    let textLuma=0,textSamples=0;
    const cam=camera?.effective??engine.cameraAtTime(t),scale=1+(cam.zoom-1)*.6;
    for(const [key,lit] of frame.lit){
      if(!lit.isText)continue;
      const g=geom.winGeom.get(key);if(!g)continue;
      const x=Math.max(0,Math.min(shot.width-1,Math.round(shot.width/2+(g.x+g.w/2-shot.width/2)*scale+cam.panX*shot.width*.6)));
      const y=Math.max(0,Math.min(shot.height-1,Math.round(geom.horizon+(g.y+g.h/2-geom.horizon)*scale+cam.panY*shot.height*.6)));
      const j=(y*shot.width+x)*4;
      textLuma+=.2126*pixels[j]+.7152*pixels[j+1]+.0722*pixels[j+2];textSamples++;
    }
    const textMean=textSamples?textLuma/textSamples:null;
    const localText=inspectText?sampleTextSeparation(pixels,shot.width,shot.height,geom,frame.lit,cam):null;
    const sameCaches=skyCache===renderer.staticCache&&buildingCache===renderer.structureCache&&staticBuilds===renderer.stats.staticBuilds&&structureBuilds===renderer.stats.structureBuilds;
    // The fixed firework-hold fixture is beyond the entire shell build.
    // Measure the actual particles against the unchanged plan, not against
    // a candidate renderer's own declared positions or brightness.
    let fireworkHold=null;
    if(inspectFirework&&shot.id==="firework-hold"){
      const plan=engine.units[0]?.firework, fw=frame.firework;
      if(!plan||!fw)throw Error("Missing firework hold fixture: "+shot.key);
      if(!engine.reducedMotion&&!plan.foreground&&(plan.pages?.length??1)===1){
        const dots=plan.shells.flatMap(s=>s.dots);
        const valid=dots.length>0&&fw.sparks.length===dots.length&&fw.sparks.every(s=>s.r===1)&&!fw.rockets.length&&!fw.flashes.length;
        const errors=valid?dots.map((d,i)=>Math.hypot((fw.sparks[i].x-d.x)/plan.pitchX,(fw.sparks[i].y-d.y)/plan.pitchY)):[];
        const ratios=valid?dots.map((d,i)=>fw.sparks[i].a/d.b):[];
        fireworkHold={valid,targetCount:dots.length,maxTargetError:valid?Math.max(...errors):null,
          minInkRatio:valid?Math.min(...ratios):null,maxInkRatio:valid?Math.max(...ratios):null};
      }
    }
    return {canvas,pixels,hash,resolved,t,firstFrameMs,layers,sameCaches,camera,safeCamera,textMean,textSamples,localText,fireworkHold,weather:engine.effectiveWeather,reducedMotion:engine.reducedMotion,fullLitHash:jsonHash([...frame.lit]), durationMs:engine.durationMs,
      projection:{scaleX:geom.scaleX,scaleY:geom.scaleY,offsetX:geom.offsetX??0,horizon:geom.horizon,windows:geom.winGeom},
      cityHash:jsonHash(engine.city), mappingHash:jsonHash(engine.units.map(u=>({kind:u.kind,map:u.map,strip:u.strip,firework:u.firework}))),
      textWindows:frame.textCount,fireworkSparks:frame.firework?.sparks.length??0,
      displayTowers:engine.city.buildings.filter(b=>b.isDisplay).map(b=>({cols:b.windowCols,rows:b.windowRows,height:b.height})),worldHeight:engine.city.worldHeight,
      textHash:jsonHash([...frame.lit].filter(([,w])=>w.isText)),fireworkHash:jsonHash(frame.firework??null),
      actualPhase:engine.transportAt(t)?.phase};
  } finally {engine.destroy();}
}
// Explicit pixel-space scope independent of the production projection helper.
// City, mapping and animation are compared separately below.
function framingMatches(a,b,shot) {
  const k=1-0.16*Math.max(0,Math.min(1,(1.24-shot.width/shot.height)/(1.24-9/16)));
  const close=(x,y)=>Math.abs(x-y)<1e-6;
  if(!close(b.scaleX,a.scaleX*k)||!close(b.scaleY,a.scaleY*k)||
     !close(b.offsetX,shot.width*(1-k)/2)||!close(a.horizon,b.horizon)||
     a.windows.size!==b.windows.size)return false;
  for(const [key,p] of a.windows){
    const q=b.windows.get(key);
    if(!q||!close(q.x,shot.width/2+(p.x-shot.width/2)*k)||
       !close(q.y,a.horizon+(p.y-a.horizon)*k)||
       !close(q.w,Math.max(1,p.w*k))||!close(q.h,Math.max(1,p.h*k))||
       !close(q.fade,p.fade))return false;
  }
  return true;
}
function thumb(canvas,ctx,x,y,w,h) {
  const scale=Math.min(w/canvas.width,h/canvas.height);
  ctx.drawImage(canvas,x+(w-canvas.width*scale)/2,y+(h-canvas.height*scale)/2,canvas.width*scale,canvas.height*scale);
}
const rows=[];
let failures=0;
try {
  git("worktree","add","--detach",baseRoot,baseSha);
  symlinkSync(join(root,"node_modules"),join(baseRoot,"node_modules"),"dir");
  // The fixed reference must remain available even after a squash merge.
  try { git("cat-file","-e",U13A_REFERENCE_SHA+"^{commit}"); }
  catch { git("fetch","--no-tags","origin",U13A_REFERENCE_SHA); }
  git("worktree","add","--detach",referenceRoot,U13A_REFERENCE_SHA);
  symlinkSync(join(root,"node_modules"),join(referenceRoot,"node_modules"),"dir");
  await bundle(baseRoot,join(tmp,"base.mjs"),"node");
  await bundle(root,join(tmp,"head.mjs"),"node");
  const base=await import(pathToFileURL(join(tmp,"base.mjs")).href);
  const head=await import(pathToFileURL(join(tmp,"head.mjs")).href);
  base.setCanvasFactory(createCanvas);head.setCanvasFactory(createCanvas);
  const baseVersion=base.createDefaultShowConfig().rendererVersion, headVersion=head.createDefaultShowConfig().rendererVersion;
  const sameVersion=baseVersion===headVersion;
  // Each U13c transition changes one theme. Preserve historical scopes and
  // the normal same-version strict contract.
  const winterTransition=baseVersion==="0.4.0"&&headVersion==="0.4.1";
  const harborTransition=baseVersion==="0.4.1"&&headVersion==="0.4.2";
  const moonlitTransition=baseVersion==="0.4.2"&&headVersion==="0.4.3";
  const neonTransition=baseVersion==="0.4.3"&&headVersion==="0.4.4";
  const noirTransition=baseVersion==="0.4.4"&&headVersion==="0.4.5";
  const decoTransition=baseVersion==="0.4.5"&&headVersion==="0.4.6";
  const cinemaTransition=baseVersion==="0.4.6"&&headVersion==="0.4.7";
  const framingTransition=baseVersion==="0.4.7"&&headVersion==="0.4.8";
  const skyTransition=baseVersion==="0.4.8"&&headVersion==="0.4.9";
  const lightingTransition=baseVersion==="0.4.9"&&headVersion==="0.4.10";
  const waterTransition=baseVersion==="0.4.10"&&headVersion==="0.4.11";
  const motionTransition=baseVersion==="0.4.11"&&headVersion==="0.4.12";
  const gradeTransition=baseVersion==="0.4.12"&&headVersion==="0.4.13";
  const compositionTransition=baseVersion==="0.4.13"&&headVersion==="0.4.14";
  // U16a changes only unsupported fallback symbols and static segments that
  // cannot hold whole glyphs. These 42 frozen square-mask shots are controls.
  const typographyLayoutTransition=baseVersion==="0.4.14"&&headVersion==="0.4.15";
  const typographyOpticsTransition=baseVersion==="0.4.15"&&headVersion==="0.4.16";
  const typographyFireworkTransition=baseVersion==="0.4.16"&&headVersion==="0.4.17";
  let improvedDenseOptics=0;
  let u14Entry=null,cumulativeSheet=null,cumulativeCtx=null;
  const cumulativeRows=[];
  if(gradeTransition){
    try { git("cat-file","-e",U14_ENTRY_SHA+"^{commit}"); }
    catch { git("fetch","--no-tags","origin",U14_ENTRY_SHA); }
    git("worktree","add","--detach",u14Root,U14_ENTRY_SHA);
    symlinkSync(join(root,"node_modules"),join(u14Root,"node_modules"),"dir");
    await bundle(u14Root,join(tmp,"u14-entry.mjs"),"node");
    u14Entry=await import(pathToFileURL(join(tmp,"u14-entry.mjs")).href);
    u14Entry.setCanvasFactory(createCanvas);
    if(u14Entry.createDefaultShowConfig().rendererVersion!=="0.4.6")throw Error("Unexpected U14 entry renderer");
    cumulativeSheet=createCanvas(1200,CASES.length*180+40);cumulativeCtx=cumulativeSheet.getContext("2d");
    cumulativeCtx.fillStyle="#10151d";cumulativeCtx.fillRect(0,0,cumulativeSheet.width,cumulativeSheet.height);
    cumulativeCtx.fillStyle="#fff";cumulativeCtx.font="18px sans-serif";
    cumulativeCtx.fillText("Before U14 "+U14_ENTRY_SHA.slice(0,7),245,25);cumulativeCtx.fillText("U14f "+headSha.slice(0,7),675,25);
    mkdirSync(join(output,"u14-entry"),{recursive:true});
  }
  const affectedTheme=winterTransition?"winter-letter":harborTransition?"harbor-lights":moonlitTransition?"moonlit-city":neonTransition?"neon-future":noirTransition?"minimal-noir":decoTransition?"midnight-gold":null;
  const strict=process.argv.includes("--strict")||sameVersion||typographyLayoutTransition;
  const thumbDir=join(output,"thumbnails");
  for (const folder of ["baseline","candidate","diff","thumbnails"])mkdirSync(join(output,folder),{recursive:true});
  const sheet=createCanvas(1200,CASES.length*180+40),ctx=sheet.getContext("2d");
  ctx.fillStyle="#10151d";ctx.fillRect(0,0,sheet.width,sheet.height);
  ctx.fillStyle="#fff";ctx.font="18px sans-serif";ctx.fillText("Baseline "+baseSha.slice(0,7),245,25);ctx.fillText("Candidate "+headSha.slice(0,7),675,25);
  for (const [i,shot] of CASES.entries()) {
    const cfg=configFor(base,shot);
    const inspectLayers=lightingTransition||waterTransition||motionTransition||gradeTransition||typographyOpticsTransition||typographyFireworkTransition;
    const inspectText=gradeTransition||typographyOpticsTransition;
    const a=await draw(base,cfg,shot,undefined,inspectLayers,inspectText,typographyFireworkTransition);
    const b=await draw(head,cfg,shot,a.t,inspectLayers,inspectText,typographyFireworkTransition);
    let changed=0,maxDelta=0,changedBelowHorizon=0,changedAboveWater=0;
    const lowerRow=Math.ceil(a.projection.horizon)+2;
    // Display and water camera share vertical translation. Allow the small
    // horizon/antialias/halo region, but no changes to the upper scene.
    const upperRow=Math.floor(a.projection.horizon-shot.height*.03);
    const diff=createCanvas(shot.width,shot.height), dc=diff.getContext("2d");
    const d=dc.createImageData(shot.width,shot.height);
    for(let j=0;j<a.pixels.length;j+=4){
      let delta=0;for(let k=0;k<4;k++)delta=Math.max(delta,Math.abs(a.pixels[j+k]-b.pixels[j+k]));
      if(delta){changed++;maxDelta=Math.max(maxDelta,delta);if(j/4>=lowerRow*shot.width)changedBelowHorizon++;if(j/4<upperRow*shot.width)changedAboveWater++;}
      d.data[j]=delta?255:0; d.data[j+1]=delta?Math.min(255,delta*4):0; d.data[j+3]=255;
    }
    if(changed){dc.putImageData(d,0,0);png(join(output,"diff",shot.key+".png"),diff);}
    const sameGeometry=a.cityHash===b.cityHash, sameMapping=a.mappingHash===b.mappingHash;
    const sameTime=a.t===b.resolved&&a.durationMs===b.durationMs;
    const expectVisible=shot.id==="wallpaper"?a.textWindows===0&&a.fireworkSparks===0:
      shot.id==="firework-hold"?a.fireworkSparks>0:a.textWindows>0;
    if(!expectVisible)throw Error("Baseline fixture has unexpected content: "+shot.key);
    const sameContent=a.textWindows===b.textWindows&&a.fireworkSparks===b.fireworkSparks;
    const sameText=a.textHash===b.textHash, sameFirework=a.fireworkHash===b.fireworkHash;
    const samePhase=a.actualPhase===b.actualPhase;
    if(strict&&(changed||!sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFirework||!samePhase))failures++;
    // U14a changes only rendered depth, never the generated city or message.
    if(cinemaTransition&&(!changed||!sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFirework||!samePhase)){
      failures++;console.error("U14a pixel scope/geometry/content violation: "+shot.key);
    }
    const sameFramingContract=!framingTransition||framingMatches(a.projection,b.projection,shot);
    if(framingTransition&&((shot.width/shot.height<1.24?changed===0:changed!==0)||!sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFirework||!samePhase||!sameFramingContract)){
      failures++;console.error("U14a-2 projection/scope/content violation: "+shot.key);
    }
    const projectionHash=p=>jsonHash({scaleX:p.scaleX,scaleY:p.scaleY,offsetX:p.offsetX,horizon:p.horizon,windows:[...p.windows]});
    const sameProjection=projectionHash(a.projection)===projectionHash(b.projection);
    // U14b: only the atmosphere behind the existing scene may change.
    // Leave a two-row tolerance at the fractional antialiased waterline,
    // but require all water/shore pixels below it to be identical.
    if(skyTransition&&(!changed||changedBelowHorizon!==0||!sameProjection||!sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFirework||!samePhase)){
      failures++;console.error("U14b sky scope/projection/content violation: "+shot.key);
    }
    const sameFullLit=a.fullLitHash===b.fullLitHash;
    const sameStaticLayer=(lightingTransition||waterTransition||motionTransition||gradeTransition||typographyOpticsTransition||typographyFireworkTransition)?a.layers.skyHash===b.layers.skyHash:null;
    let changedStructurePixels=0,structureSupportMismatch=0;
    if(lightingTransition){
      const p=a.layers.structurePixels,q=b.layers.structurePixels;
      for(let j=0;j<p.length;j+=4){
        if(p[j]!==q[j]||p[j+1]!==q[j+1]||p[j+2]!==q[j+2]||p[j+3]!==q[j+3])changedStructurePixels++;
        // Preserve the strong-alpha mask in both directions.
        if(strongAlphaSupportChanged(p[j+3],q[j+3]))structureSupportMismatch++;
      }
      if(!changed||!changedBelowHorizon||!changedStructurePixels||structureSupportMismatch||!sameStaticLayer||!a.sameCaches||!b.sameCaches||
        !sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFullLit||!sameFirework||!samePhase||!sameProjection){
        failures++;console.error("U14c light scope/reflection/content violation: "+shot.key);
      }
    }
    if(waterTransition){
      const p=a.layers.structurePixels,q=b.layers.structurePixels;
      for(let j=0;j<p.length;j+=4)if(p[j]!==q[j]||p[j+1]!==q[j+1]||p[j+2]!==q[j+2]||p[j+3]!==q[j+3])changedStructurePixels++;
      if(!changed||!changedBelowHorizon||changedAboveWater||changedStructurePixels||!sameStaticLayer||!a.sameCaches||!b.sameCaches||
        !sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFullLit||!sameFirework||!samePhase||!sameProjection){
        failures++;console.error("U14d water scope/projection/content violation: "+shot.key);
      }
    }
    if(motionTransition){
      const p=a.layers.structurePixels,q=b.layers.structurePixels;
      for(let j=0;j<p.length;j+=4)if(p[j]!==q[j]||p[j+1]!==q[j+1]||p[j+2]!==q[j+2]||p[j+3]!==q[j+3])changedStructurePixels++;
      const fixedControl=shot.id==="firework-hold"&&shot.camera==="fixed"&&shot.weather==="clear"&&!shot.lowMotion;
      const expectWeatherChange=b.weather.kind!=="clear"||b.reducedMotion;
      const requested=b.camera?.requested;
      const identity=!b.reducedMotion||(requested?.zoom===1&&requested.panX===0&&requested.panY===0);
      if((fixedControl&&changed)||(expectWeatherChange&&!changed)||changedStructurePixels||!sameStaticLayer||!a.sameCaches||!b.sameCaches||
        !sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFullLit||!sameFirework||!samePhase||!sameProjection||!b.safeCamera||!identity){
        failures++;console.error("U14e weather/camera scope or content violation: "+shot.key);
      }
    }
    // U14g: compact stages keep only the display towers the text needs and
    // give several towers a height rhythm. Landscape and compact shots
    // whose display towers did not change are exact controls; otherwise the
    // city and mapping may change but never the message, timing or scale.
    let compositionCheck=null;
    if(compositionTransition){
      const compact=shot.width/shot.height<1.24;
      const sameTowers=jsonHash(a.displayTowers)===jsonHash(b.displayTowers);
      const exact=!compact||sameTowers;
      const glyphScale=b.projection.scaleX/a.projection.scaleX;
      const ratio=a.textMean===null||a.textMean===0?null:b.textMean/a.textMean;
      compositionCheck={compact,exact,baselineTowers:a.displayTowers.length,candidateTowers:b.displayTowers.length,glyphScale,textLumaRatio:ratio};
      const ok=exact
        ?changed===0&&sameGeometry&&sameMapping&&sameTime&&sameContent&&sameText&&sameFirework&&samePhase
        :changed>0&&sameTime&&samePhase&&sameContent&&b.safeCamera&&a.worldHeight===b.worldHeight&&
          (b.displayTowers.length<a.displayTowers.length
            // A focused run keeps whole display towers able to hold a glyph.
            ?Math.min(...b.displayTowers.map(t=>t.rows))>=Math.min(...a.displayTowers.map(t=>t.rows))
            // Rhythm only: same columns, and the shortest tower (text row anchor) is unchanged.
            :b.displayTowers.length===a.displayTowers.length&&jsonHash(b.displayTowers.map(t=>t.cols))===jsonHash(a.displayTowers.map(t=>t.cols))&&
              Math.min(...b.displayTowers.map(t=>t.rows))===Math.min(...a.displayTowers.map(t=>t.rows)))&&
          glyphScale>=0.96&&(ratio===null||ratio>=0.95);
      if(!ok){failures++;console.error("U14g compact composition violation: "+shot.key+" "+JSON.stringify(compositionCheck));}
    }
    const sameCamera=jsonHash(a.camera)===jsonHash(b.camera);
    let fireworkCheck=null;
    if(typographyFireworkTransition){
      const sameStructure=digest(a.layers.structurePixels)===digest(b.layers.structurePixels);
      // All non-firework shots and flash-free fallback holds are exact
      // pixel controls. Only a normally animated word may change.
      const animated=!!a.fireworkHold;
      const hold=b.fireworkHold;
      const registered=animated?!!(hold?.valid&&a.fireworkHold.valid&&hold.targetCount===a.fireworkHold.targetCount&&
        hold.maxTargetError<=1e-7&&hold.minInkRatio>=.9-1e-9&&hold.maxInkRatio<=1+1e-9):hold===null;
      fireworkCheck={animated,sameStructure,registered,baseline:a.fireworkHold,candidate:hold};
      if(!sameStructure||!sameStaticLayer||!sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFullLit||!samePhase||
        !sameProjection||!sameCamera||!a.safeCamera||!b.safeCamera||!a.sameCaches||!b.sameCaches||!registered||
        (!animated&&(changed!==0||!sameFirework))){
        failures++;console.error("U16c firework scope/registration violation: "+shot.key+" "+JSON.stringify(fireworkCheck));
      }
    }
    const textLumaRatio=a.textMean===null||a.textMean===0?null:b.textMean/a.textMean;
    const localTextSeparation=gradeTransition||typographyOpticsTransition?compareTextSeparation(a.localText,b.localText):null;
    let opticsCheck=null;
    if(typographyOpticsTransition){
      const sameStructure=digest(a.layers.structurePixels)===digest(b.layers.structurePixels);
      const backgrounds=[];
      for(const [key,sample] of a.localText){
        const next=b.localText.get(key);
        if(sample&&next)backgrounds.push(sample.background-next.background);
      }
      const meanBackgroundDecrease=backgrounds.length?backgrounds.reduce((s,v)=>s+v,0)/backgrounds.length:null;
      opticsCheck={sameStructure,meanBackgroundDecrease};
      if(!sameStructure||!sameStaticLayer||!sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFullLit||!sameFirework||!samePhase||
         !sameProjection||!sameCamera||!b.safeCamera||!a.sameCaches||!b.sameCaches||a.textSamples!==b.textSamples||
         (a.textWindows===0&&changed!==0)||!localTextSeparation.ok||(textLumaRatio!==null&&textLumaRatio<.98)){
        failures++;console.error("U16b local optics scope/visibility violation: "+shot.key+" "+JSON.stringify(opticsCheck));
      }
      if(shot.id==="dense-hold"&&changed>0&&meanBackgroundDecrease!==null&&meanBackgroundDecrease>.1)improvedDenseOptics++;
    }
    if(gradeTransition){
      const p=a.layers.structurePixels,q=b.layers.structurePixels;
      for(let j=0;j<p.length;j+=4){
        if(p[j]!==q[j]||p[j+1]!==q[j+1]||p[j+2]!==q[j+2]||p[j+3]!==q[j+3])changedStructurePixels++;
        if(strongAlphaSupportChanged(p[j+3],q[j+3]))structureSupportMismatch++;
      }
      if(!changed||sameStaticLayer||!changedStructurePixels||structureSupportMismatch||!a.sameCaches||!b.sameCaches||
        !sameGeometry||!sameMapping||!sameTime||!sameContent||!sameText||!sameFullLit||!sameFirework||!samePhase||!sameProjection||!sameCamera||!b.safeCamera||
        a.textSamples!==b.textSamples||(textLumaRatio!==null&&textLumaRatio<.98)){
        failures++;console.error("U14f grading scope/visibility violation: "+shot.key);
      }
      // Empty wallpaper/firework shots have no text panes; their existing
      // emission/firework/content assertions still apply. Missing pane samples fail.
      if(!localTextSeparation.ok){
        failures++;console.error("U14f local text separation violation: "+shot.key+" "+JSON.stringify(localTextSeparation));
      }
      // The whole U14 programme may change projection/camera; not its authored city or message.
      const original=await draw(u14Entry,cfg,shot,a.t);
      const equal={
        city:original.cityHash===b.cityHash,mapping:original.mappingHash===b.mappingHash,
        time:original.resolved===b.resolved&&original.durationMs===b.durationMs,
        content:original.textWindows===b.textWindows&&original.fireworkSparks===b.fireworkSparks,
        text:original.textHash===b.textHash,fullLit:original.fullLitHash===b.fullLitHash,
        firework:original.fireworkHash===b.fireworkHash,phase:original.actualPhase===b.actualPhase,
      };
      if(!Object.values(equal).every(Boolean)||!b.safeCamera||!original.sameCaches){
        failures++;console.error("U14 cumulative semantic violation: "+shot.key);
      }
      const y=40+i*180;
      cumulativeCtx.fillStyle="#fff";cumulativeCtx.font="14px sans-serif";
      cumulativeCtx.fillText(shot.theme,12,y+28);cumulativeCtx.fillText(shot.id,12,y+48);
      thumb(original.canvas,cumulativeCtx,200,y,420,168);thumb(b.canvas,cumulativeCtx,630,y,420,168);
      png(join(output,"u14-entry",shot.key+".png"),original.canvas);
      cumulativeRows.push({...shot,timeMs:a.t,beforeHash:original.hash,afterHash:b.hash,equal,
        beforeTextMean:original.textMean,afterTextMean:b.textMean,candidateSafeCamera:b.safeCamera});
    }
    if(affectedTheme){
      const scopeOk=shot.theme===affectedTheme?changed>0:changed===0&&sameGeometry;
      if(!scopeOk||!sameMapping||!sameTime||!sameContent){
        failures++;console.error("U13c scope/mapping/content violation ("+affectedTheme+"): "+shot.key);
      }
    }
    const y=40+i*180;
    ctx.fillStyle="#fff";ctx.font="14px sans-serif";ctx.fillText(shot.theme,12,y+28);ctx.fillText(shot.id,12,y+48);
    ctx.fillText(changed+" px changed",12,y+70);
    thumb(a.canvas,ctx,200,y,420,168);thumb(b.canvas,ctx,630,y,420,168);
    png(join(output,"baseline",shot.key+".png"),a.canvas);
    png(join(output,"candidate",shot.key+".png"),b.canvas);
    const t=createCanvas(240,240);thumb(a.canvas,t.getContext("2d"),0,0,240,240);png(join(thumbDir,shot.key+".png"),t);
    rows.push({...shot,timeMs:a.t,candidateResolvedTimeMs:b.resolved,baselineDurationMs:a.durationMs,candidateDurationMs:b.durationMs,
      baselineHash:a.hash,candidateHash:b.hash,changedPixels:changed,maxChannelDelta:maxDelta,sameGeometry,sameMapping,sameTime,sameContent,sameText,sameFirework,samePhase,sameFramingContract,sameProjection,changedBelowHorizon,changedAboveWater,sameFullLit,sameStaticLayer,changedStructurePixels,structureSupportMismatch,sameCamera,textLumaRatio,localTextSeparation,opticsCheck,fireworkCheck,compositionCheck,baselineTextMean:a.textMean,candidateTextMean:b.textMean,sameCaches:a.sameCaches&&b.sameCaches,candidateCamera:b.camera,candidateSafeCamera:b.safeCamera,candidateReducedMotion:b.reducedMotion,
      baselineFirstFrameMs:a.firstFrameMs,candidateFirstFrameMs:b.firstFrameMs,
      baselineTextWindows:a.textWindows,candidateTextWindows:b.textWindows,baselineFireworkSparks:a.fireworkSparks,candidateFireworkSparks:b.fireworkSparks});
  }
  if(typographyOpticsTransition&&!improvedDenseOptics){
    failures++;console.error("U16b did not improve local dark-space samples in any dense control");
  }
  if(gradeTransition){
    png(join(output,"u14-cumulative-contact-sheet.png"),cumulativeSheet);
    const gc=cumulativeCtx,gray=gc.getImageData(0,0,cumulativeSheet.width,cumulativeSheet.height);
    for(let i=0;i<gray.data.length;i+=4){const v=Math.round(.2126*gray.data[i]+.7152*gray.data[i+1]+.0722*gray.data[i+2]);gray.data[i]=gray.data[i+1]=gray.data[i+2]=v;}
    gc.putImageData(gray,0,0);png(join(output,"u14-cumulative-contact-sheet-gray.png"),cumulativeSheet);
    writeFileSync(join(output,"u14-cumulative-report.json"),JSON.stringify({entrySha:U14_ENTRY_SHA,headSha,rows:cumulativeRows},null,2)+"\n");
  }
  png(join(output,"contact-sheet.png"),sheet);
  // Same actual rendered frames, same sizing; only luminance changes.
  const graySheet=createCanvas(sheet.width,sheet.height),gc=graySheet.getContext("2d");
  gc.drawImage(sheet,0,0);
  const grayscale=gc.getImageData(0,0,sheet.width,sheet.height);
  for(let i=0;i<grayscale.data.length;i+=4){const v=Math.round(0.2126*grayscale.data[i]+0.7152*grayscale.data[i+1]+0.0722*grayscale.data[i+2]);grayscale.data[i]=grayscale.data[i+1]=grayscale.data[i+2]=v;}
  gc.putImageData(grayscale,0,0);png(join(output,"contact-sheet-gray.png"),graySheet);
  writeFileSync(join(output,"golden-report.json"),JSON.stringify({baseSha,headSha,strict,winterTransition,harborTransition,moonlitTransition,neonTransition,noirTransition,decoTransition,cinemaTransition,framingTransition,skyTransition,lightingTransition,waterTransition,motionTransition,gradeTransition,compositionTransition,typographyOpticsTransition,typographyFireworkTransition,improvedDenseOptics,affectedTheme,failures,rows},null,2)+"\n");
  if (!process.argv.includes("--no-perf")) {
    const perf=await benchmarkPair(base,head,createCanvas,c=>c.toBuffer("image/png"));
    await bundle(referenceRoot,join(tmp,"reference.mjs"),"node");
    const reference=await import(pathToFileURL(join(tmp,"reference.mjs")).href);
    reference.setCanvasFactory(createCanvas);
    // Load the pinned fixture AND measurement protocol, never the current PR's.
    const frozen=await import(pathToFileURL(join(referenceRoot,"scripts","u13a-perf.mjs")).href);
    const cumulative=referenceReport(await frozen.benchmarkPair(reference,head,createCanvas,c=>c.toBuffer("image/png")));
    const env={node:process.version,platform:platform(),arch:arch(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem(),backend:"@napi-rs/canvas",note:"Both viewport profiles measured on the SAME host; not physical mobile data."};
    writeFileSync(join(output,"performance.json"),JSON.stringify({baseSha,headSha,env,dependencyLockSha256:digest(readFileSync(join(root,"package-lock.json"))),reviewThresholdPct:10,rows:perf,cumulative},null,2)+"\n");
    for(const p of perf)console.log(p.before.profile,p.before.key,"frame p95",p.frameP95ChangePct.toFixed(1)+"%","export p95",p.exportP95ChangePct.toFixed(1)+"%",p.frameP95ChangePct>10||p.exportP95ChangePct>10?"REVIEW":"");
    for(const p of cumulative.rows)console.log("U13a reference",p.before.profile,p.before.key,"frame p95",p.frameP95ChangePct.toFixed(1)+"%","export p95",p.exportP95ChangePct.toFixed(1)+"%");
    if(cumulative.reviewRequired)console.warn("::warning::U13a cumulative p95 regression exceeds 10%; controlled rerun and explicit PR review required: "+JSON.stringify(cumulative.findings));
  }
  // A real browser/device harness: the exact same case and measurement code,
  // compiled against both engine versions, with the production font files.
  const browser=join(output,"browser");
  mkdirSync(browser,{recursive:true});
  await bundle(baseRoot,join(browser,"base.mjs"),"browser");
  await bundle(root,join(browser,"head.mjs"),"browser");
  await bundle(referenceRoot,join(browser,"reference.mjs"),"browser");
  mkdirSync(join(browser,"reference"),{recursive:true});
  for(const f of ["u13a-cases.mjs","u13a-perf.mjs"])
    cpSync(join(referenceRoot,"scripts",f),join(browser,"reference",f));
  for(const f of ["u13a-browser.html","u13a-browser.mjs","u13a-cases.mjs","u13a-perf.mjs","u13a-reference.mjs"])
    cpSync(join(root,"scripts",f),join(browser,f));
  if(existsSync(join(root,"dist","fonts")))cpSync(join(root,"dist","fonts"),join(browser,"fonts"),{recursive:true});
  writeFileSync(join(browser,"source.json"),JSON.stringify({baseSha,headSha,referenceSha:U13A_REFERENCE_SHA,dependencyLockSha256:digest(readFileSync(join(root,"package-lock.json")))},null,2)+"\n");
  console.log("U13a: "+rows.length+" cases, "+failures+" strict failures. "+output);
  if(failures)process.exitCode=1;
} finally {
  if(existsSync(u14Root))git("worktree","remove","--force",u14Root);
  if(existsSync(referenceRoot))git("worktree","remove","--force",referenceRoot);
  if(existsSync(baseRoot))git("worktree","remove","--force",baseRoot);
  rmSync(tmp,{recursive:true,force:true});
}
