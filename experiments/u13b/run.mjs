import { build } from "esbuild";
import { chromium } from "@playwright/test";
import { createServer } from "node:http";
import { mkdir, readFile, writeFile, cp, stat, rm } from "node:fs/promises";
import { resolve, join, extname, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { CASES, PERF_PROFILES } from "../../scripts/u13a-cases.mjs";
import { hybridPlugin } from "./bundle-plugin.mjs";
const here=dirname(fileURLToPath(import.meta.url)),root=resolve(here,"../.."),out=join(root,"test-results/u13b-pilot"),site=join(out,"site");
const blind=join(out,"blind-review"),evidence=join(out,"evidence");
// Remove prior generated blind/visual evidence to prevent stale pairs.
await rm(blind,{recursive:true,force:true});
await rm(join(evidence,"visual"),{recursive:true,force:true});
for(const p of [site,blind,evidence])await mkdir(p,{recursive:true});
await build({entryPoints:[join(here,"browser-entry.mjs")],plugins:[hybridPlugin()],bundle:true,format:"esm",platform:"browser",target:"es2022",outfile:join(site,"lab.mjs")});
const baseHtml=await readFile(join(here,"index.html"),"utf8");
const scriptTag='<script type="module"';
if(baseHtml.includes("sky.webp")||baseHtml.split(scriptTag).length!==2)throw Error("Invalid control HTML/preload insertion point");
await writeFile(join(site,"index.html"),baseHtml);
await writeFile(join(site,"sky.html"),baseHtml.replace(scriptTag,'<link rel="preload" as="image" href="./assets/sky.webp" type="image/webp">'+scriptTag));
await cp(join(here,"assets"),join(site,"assets"),{recursive:true});
try{await cp(join(root,"dist/fonts"),join(site,"fonts"),{recursive:true});}catch(e){if(e.code!=="ENOENT")throw e;}
const manifest=JSON.parse(await readFile(join(here,"assets/manifest.json"),"utf8"));
const assets=[];
for(const [name,info] of Object.entries(manifest.assets)){
  const bytes=await readFile(join(site,"assets",name));
  if(bytes.length!==info.bytes)throw Error("Asset manifest mismatch "+name);
  const sha256=createHash("sha256").update(bytes).digest("hex");
  if(info.sha256&&sha256!==info.sha256)throw Error("Asset checksum mismatch "+name);
  if(name.endsWith(".webp")&&(bytes.toString("ascii",0,4)!=="RIFF"||bytes.toString("ascii",8,12)!=="WEBP"))throw Error("Wrong asset format "+name);
  assets.push({name,...info,sha256});
}
const totalAssetBytes=assets.reduce((a,b)=>a+b.bytes,0);
if(totalAssetBytes>300*1024)throw Error("Pilot raster budget >300 KiB");
const mime={".html":"text/html",".mjs":"text/javascript",".png":"image/png",".webp":"image/webp",".svg":"image/svg+xml",".woff2":"font/woff2",".css":"text/css",".json":"application/json"};
const server=createServer(async(req,res)=>{
  try{
    const rel=new URL(req.url,"http://localhost").pathname;
    const path=resolve(site,"."+ (rel==="/"?"/index.html":rel));
    if(!path.startsWith(site+sep))throw Error("Invalid path");
    res.writeHead(200,{"Content-Type":mime[extname(path)]??"application/octet-stream","Cache-Control":"no-store"});
    res.end(await readFile(path));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const url="http://127.0.0.1:"+server.address().port+"/";
const browser=await chromium.launch({headless:true});
const shots=CASES.filter(s=>s.theme==="midnight-gold");
const other=CASES.filter(s=>s.theme!=="midnight-gold");
const keyRows=[],results=[],perf=[],panPerf=[],cold=[],errors=[];
const quantile=(a,q)=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*q)-1];
const stats=a=>({p50:quantile(a,.5),p95:quantile(a,.95),samples:a});
const cmp=(a,b)=>100*(b-a)/Math.max(a,.001);
const variants=["procedural","sky-only","hybrid"];
const contrasts=[
  {id:"sky",control:"procedural",candidate:"sky-only"},
  {id:"perspective",control:"sky-only",candidate:"hybrid"},
];
const metricContrasts=[...contrasts,{id:"combined",control:"procedural",candidate:"hybrid"}];
// Rotate all three modes and reverse on the next cycle to balance ordering.
const order=i=>{const seq=i%6<3?variants:[...variants].reverse();const offset=i%3;return [...seq.slice(offset),...seq.slice(0,offset)];};
const otherOrder=i=>i%2?["hybrid","procedural"]:["procedural","hybrid"];
const comparisons=(v,delta)=>Object.fromEntries(metricContrasts.map(({id,control,candidate})=>[id,{control,candidate,...delta(v[control],v[candidate])}]));
// Neutral set identifiers: only the evidence artifact reveals the factor.
const blindContrasts=randomBytes(1)[0]%2?[...contrasts].reverse():contrasts;
const metadata={browser:browser.version(),node:process.version,platform:process.platform,arch:process.arch,source:execFileSync("git",["rev-parse","HEAD"],{cwd:root,encoding:"utf8"}).trim(),lockSha256:createHash("sha256").update(await readFile(join(root,"package-lock.json"))).digest("hex"),note:"Hosted Chromium, not physical devices; first-frame time is isolated lab navigation to painted frame."};
async function run(args,throttle=false){
  const context=await browser.newContext({viewport:{width:args.width??960,height:args.height??960},deviceScaleFactor:1});
  try{
    const page=await context.newPage();
    if(throttle){
      const cdp=await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled",{cacheDisabled:true});
      await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:40,downloadThroughput:10*1024*1024/8,uploadThroughput:2*1024*1024/8});
    }
    const mode=args.preflight?"sky-only":args.variant;
    if(!variants.includes(mode))throw Error("Unknown pilot variant "+mode);
    const wantsSky=mode!=="procedural",skyRequests=[];
    page.on("request",request=>{if(new URL(request.url()).pathname==="/assets/sky.webp")skyRequests.push("sky.webp");});
    await page.goto(new URL(wantsSky?"sky.html":"index.html",url).href,{waitUntil:"load"});
    await page.waitForFunction(()=>typeof window.runPilot==="function");
    const result=args.preflight?await page.evaluate(()=>window.validatePilotAssets()):await page.evaluate(args=>window.runPilot(args),args);
    if(wantsSky!==Boolean(skyRequests.length))throw Error("Unexpected sky network requests for "+mode+": "+skyRequests.length);
    if(args.coldOnly&&wantsSky!==result.resources.some(x=>x.name==="sky.webp"))throw Error("Unexpected cold sky resource entries for "+mode);
    return {...result,skyRequests};
  }finally{await context.close();}
}
function checkPair(a,b,shot){
  if(a.city!==b.city||a.mapping!==b.mapping||a.lit!==b.lit||a.t!==b.t||a.durationMs!==b.durationMs||a.textCount!==b.textCount||a.fireworkCount!==b.fireworkCount||JSON.stringify(a.cameras.map(x=>x.camera))!==JSON.stringify(b.cameras.map(x=>x.camera)))throw Error("Geometry, timing, camera or text changed "+shot.key);
  if(shot.theme!=="midnight-gold"&&(a.hash!==b.hash||JSON.stringify(a.cameras)!==JSON.stringify(b.cameras)))throw Error("Non-pilot theme changed "+shot.key);
  if(shot.theme==="midnight-gold"&&a.hash===b.hash)throw Error("Pilot did not change pixels "+shot.key);
}
function compact(v){
  const {png,city,mapping,lit,files,...rest}=v;
  return rest;
}
// The browser has decoded these exact blobs; verify byte-for-byte persistence
// and keep the variant names, files and checksums outside the blind artifact.
async function saveArtifacts(shot,variant,files,record){
  const expected=new Set(["camera-0.png","camera-25.png","camera-50.png","camera-75.png","camera-100.png","export-1x.png","export-1x.jpg","export-2x.png","export-2x.jpg"]);
  if(record){
    const motion=files.filter(f=>/^motion\.(webm|mp4)$/.test(f.name));
    if(motion.length!==1)throw Error("Missing/duplicate motion evidence");
    expected.add(motion[0].name);
  }
  const dir=join(evidence,"visual",shot.key,variant),saved=[];
  await mkdir(dir,{recursive:true});
  for(const file of files){
    if(!expected.delete(file.name))throw Error("Unexpected/duplicate evidence file "+file.name);
    const bytes=Buffer.from(file.base64,"base64"),path=join(dir,file.name);
    if(!bytes.length||bytes.length!==file.bytes)throw Error("Evidence byte count mismatch "+file.name);
    await writeFile(path,bytes);
    if(!(await readFile(path)).equals(bytes))throw Error("Evidence persistence mismatch "+file.name);
    saved.push({path:"visual/"+shot.key+"/"+variant+"/"+file.name,mime:file.mime,bytes:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex")});
  }
  if(expected.size)throw Error("Missing evidence files: "+[...expected].join(", "));
  return saved;
}
let preflight=null;
const visual=[];
function reviewPage(){
  const rows=keyRows.map(r=>'<section><h2>'+r.key+'</h2><div class="pair"><figure><img src="'+r.key+'-A.png"><figcaption>A</figcaption></figure><figure><img src="'+r.key+'-B.png"><figcaption>B</figcaption></figure></div><p>Score both: composition, depth, material realism, emotional atmosphere, legibility (each 1–5).</p></section>').join("");
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>Blind review</title><style>body{margin:24px;background:#141821;color:#eee;font:16px system-ui}section{margin:28px 0}.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px}figure{margin:0;text-align:center}img{width:100%;height:min(65vh,600px);object-fit:contain;background:#090d16}</style><h1>Blind A/B review</h1><p>Do not open the evidence folder or inspect implementation before scoring. Complete scores.csv independently.</p>'+rows+'</html>';
}
try{
  preflight=await run({preflight:true});
  // Seven unchanged golden fixtures. Compare identical snapshots and time.
  for(const [i,shot] of shots.entries()){
    const v={};
    const record=shot.id==="mixed-scroll",retain=record||shot.id==="wallpaper"||shot.id==="word-hold";
    for(const variant of order(i)){
      v[variant]=await run({key:shot.key,variant,measure:false,record,retain});
      if(retain)visual.push(...await saveArtifacts(shot,variant,v[variant].files,record));
    }
    for(const [j,{id,control,candidate}] of blindContrasts.entries()){
      checkPair(v[control],v[candidate],shot);
      const left=randomBytes(1)[0]%2?candidate:control,right=left===candidate?control:candidate;
      const key="set-"+(j+1)+"-"+shot.key;
      await writeFile(join(blind,key+"-A.png"),Buffer.from(v[left].png,"base64"));
      await writeFile(join(blind,key+"-B.png"),Buffer.from(v[right].png,"base64"));
      keyRows.push({key,fixture:shot.key,contrast:id,A:left,B:right});
    }
    results.push({key:shot.key,...Object.fromEntries(variants.map(mode=>[mode,compact(v[mode])]))});
  }
  // Other themes remain identical in the experiment build even when the pack is loaded.
  for(const [i,shot] of other.entries()){
    const v={};for(const variant of otherOrder(i))v[variant]=await run({key:shot.key,variant,measure:false});
    checkPair(v.procedural,v.hybrid,shot);
  }
  // Fixed high quality, same golden mixed-scroll fixture at both existing profiles.
  for(const [i,p] of PERF_PROFILES.entries()){
    const v={};
    for(const variant of order(i))v[variant]=await run({key:"midnight-gold-mixed-scroll",variant,width:p.width,height:p.height});
    const modes=Object.fromEntries(variants.map(mode=>[mode,{frame:stats(v[mode].samples),export:stats(v[mode].exportMs),exportRender:stats(v[mode].exportRenderMs)}]));
    perf.push({profile:p,modes,comparisons:comparisons(modes,(a,b)=>({frameP95ChangePct:cmp(a.frame.p95,b.frame.p95),exportP95ChangePct:cmp(a.export.p95,b.export.p95),exportRenderP95ChangePct:cmp(a.exportRender.p95,b.exportRender.p95)}))});
    // Panning shot, frame by frame through the whole camera move.
    const pan={};
    for(const variant of order(i+1))pan[variant]=await run({key:"midnight-gold-word-hold",variant,width:p.width,height:p.height,sweep:true});
    const panModes=Object.fromEntries(variants.map(mode=>[mode,stats(pan[mode].samples)]));
    panPerf.push({profile:p,fixture:"midnight-gold-word-hold",modes:panModes,comparisons:comparisons(panModes,(a,b)=>({frameP50ChangePct:cmp(a.p50,b.p50),frameP95ChangePct:cmp(a.p95,b.p95)}))});
    const c=Object.fromEntries(variants.map(mode=>[mode,[]]));
    for(let repeat=0;repeat<5;repeat++)for(const variant of order(repeat+i))c[variant].push(await run({key:"midnight-gold-mixed-scroll",variant,width:p.width,height:p.height,coldOnly:true},true));
    const med=Object.fromEntries(variants.map(mode=>[mode,quantile(c[mode].map(x=>x.firstFrameMs),.5)]));
    cold.push({profile:p,network:{latencyMs:40,downloadMbps:10,uploadMbps:2},runs:c,comparisons:comparisons(med,(a,b)=>({firstFrameP50ChangeMs:b-a,firstFrameP50ChangePct:cmp(a,b)}))});
  }
}catch(e){errors.push(String(e.stack??e));process.exitCode=1;}
finally{
  const exceeds=(rows,predicate)=>rows.some(row=>Object.values(row.comparisons).some(predicate));
  const reviewRequired=exceeds(perf,x=>x.frameP95ChangePct>10||x.exportP95ChangePct>10)||exceeds(panPerf,x=>x.frameP95ChangePct>10)||exceeds(cold,x=>x.firstFrameP50ChangeMs>150||x.firstFrameP50ChangePct>10);
  await writeFile(join(blind,"index.html"),reviewPage());
  const dimensions=["composition","depth","material","atmosphere","legibility"];
  await writeFile(join(blind,"scores.csv"),"reviewer,fixture,side,"+dimensions.join(",")+"\n"+keyRows.flatMap(r=>["A","B"].map(side=>","+r.key+","+side+",,,,," )).join("\n")+"\n");
  await writeFile(join(evidence,"reveal-key.json"),JSON.stringify(keyRows,null,2));
  await writeFile(join(evidence,"report.json"),JSON.stringify({metadata,variants,contrasts:metricContrasts,assets,totalAssetBytes,preflight,visual,labJsBytes:(await stat(join(site,"lab.mjs"))).size,results,nonPilotExpected:other.length,perf,panPerf,cold,reviewRequired,errors,verdict:"pending human blind review, physical devices, and export/motion visual inspection"},null,2));
  await browser.close();server.close();
  console.log("U13b pilot: "+results.length+" paired golden cases, "+totalAssetBytes+" bytes, performance review required: "+reviewRequired);
  if(errors.length)console.error(errors.join("\n"));
}
