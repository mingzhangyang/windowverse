import * as base from "./base.mjs";
import * as head from "./head.mjs";
import * as reference from "./reference.mjs";
import { PERF_PROFILES } from "./reference/u13a-cases.mjs";
import { benchmarkPair as frozenPair } from "./reference/u13a-perf.mjs";
import { referenceReport, U13A_REFERENCE_SHA } from "./u13a-reference.mjs";
import { benchmarkPair } from "./u13a-perf.mjs";
const makeCanvas=(w,h)=>Object.assign(document.createElement("canvas"),{width:w,height:h});
const encodePNG=c=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("PNG encode failed")),"image/png"));
const run=document.querySelector("#run"), download=document.querySelector("#download"), result=document.querySelector("#result");
let report;
run.onclick=async()=>{
  const device=document.querySelector("#device").value.trim(), conditions=document.querySelector("#conditions").value.trim();
  if(!device||!conditions){result.textContent="Enter physical device model and OS/power/thermal conditions before measuring.";return;}
  run.disabled=true;download.disabled=true;result.textContent="Measuring adjacent PR and fixed U13a reference…";
  try{
    const profile=PERF_PROFILES.find(p=>p.id===document.querySelector("#profile").value);
    const rows=await benchmarkPair(base,head,makeCanvas,encodePNG,[profile]);
    const source=await (await fetch("./source.json")).json();
    if(source.referenceSha!==U13A_REFERENCE_SHA)throw Error("Incorrect U13a reference source");
    const cumulative=referenceReport(await frozenPair(reference,head,makeCanvas,encodePNG,[profile]));
    report={...source,device,conditions,backend:"browser Canvas2D",userAgent:navigator.userAgent,dpr:devicePixelRatio,hardwareConcurrency:navigator.hardwareConcurrency,viewport:{width:innerWidth,height:innerHeight},deviceMemory:navigator.deviceMemory,recordedAt:new Date().toISOString(),rows,cumulative};
    result.textContent=JSON.stringify(report,null,2);download.disabled=false;
  }catch(e){result.textContent=String(e);}finally{run.disabled=false;}
};
download.onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="u13a-device-baseline.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
