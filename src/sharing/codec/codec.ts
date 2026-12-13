import {validateShowConfig,type ShowConfig} from "../../engine/config/showConfig";
import type {GlyphSnapshot} from "../../engine/glyph/glyph";
import {packBinary,unpackBinary,V4} from "./binary";
const MAX_DECODED=20000;
const MAX_ENCODED=30000;
function b64urlEncode(bytes:Uint8Array){let s=""; bytes.forEach(b=>s+=String.fromCharCode(b)); return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function b64urlDecode(str:string){ const s=str.replace(/-/g,"+").replace(/_/g,"/"); const bin=atob(s.padEnd(Math.ceil(s.length/4)*4,"=")); return Uint8Array.from(bin,c=>c.charCodeAt(0)); }
async function readBounded(stream:ReadableStream<Uint8Array>):Promise<Uint8Array<ArrayBuffer>>{
 const reader=stream.getReader(); const chunks:Uint8Array[]=[]; let total=0;
 try{
  for(;;){const {done,value}=await reader.read(); if(done)break;
   total+=value.byteLength;
   if(total>MAX_DECODED){await reader.cancel().catch(()=>{});throw new Error("decoded too large");}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(total); let offset=0;
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 return bytes;
}
// --- Glyph snapshot wire packing (M5, §11) ---------------------------------
// A canonical GlyphSnapshot carries data: number[] (one 0..1 float per
// cell) — far too verbose for a URL once a real font rasterizer produced
// smooth grayscale. On the wire each snapshot's data is quantized to one
// byte per cell (max error 1/510, invisible at window brightness) and
// base64url-packed as `data64`; decoding restores the canonical shape
// before validation. Links without snapshots (M0–M4) are untouched, and a
// raw `data` array is still accepted on decode for robustness.
type WireSnapshot=Omit<GlyphSnapshot,"data">&{data64:string};
function packSnapshots(cfg:ShowConfig):unknown{
 if(!cfg.glyphSnapshots?.length)return cfg;
 const snaps:WireSnapshot[]=cfg.glyphSnapshots.map(s=>{
  const bytes=new Uint8Array(s.data.length);
  for(let i=0;i<s.data.length;i++)bytes[i]=Math.round(Math.min(1,Math.max(0,s.data[i]!))*255);
  const {data:_omit,...rest}=s;
  return {...rest,data64:b64urlEncode(bytes)};
 });
 return {...cfg,glyphSnapshots:snaps};
}
function unpackSnapshots(obj:unknown):unknown{
 if(!obj||typeof obj!=="object"||Array.isArray(obj))return obj;
 const rec=obj as Record<string,unknown>;
 const gs=rec.glyphSnapshots;
 if(!Array.isArray(gs))return obj;
 const snaps=gs.map(s=>{
  if(!s||typeof s!=="object"||Array.isArray(s))return s;
  const r=s as Record<string,unknown>;
  if(typeof r.data64!=="string")return s; // raw data form (or invalid — validation decides)
  try{
   const bytes=b64urlDecode(r.data64);
   const data=Array.from(bytes,b=>Math.round((b/255)*1000)/1000);
   const {data64:_omit,...rest}=r;
   return {...rest,data};
  }catch{ return s; }
 });
 return {...rec,glyphSnapshots:snaps};
}
// --- Compact wire format "z." (share-link v2) -------------------------------
// Links must look trustworthy, so v2 squeezes the payload hard:
//  1. JSON diff against a FROZEN base config (V2_BASE below — never edit it;
//     old links would change meaning). Keys equal to the base are dropped,
//     `null` deletes a base key, plain objects recurse, everything else
//     (arrays, primitives) is replaced wholesale.
//  2. Scenes that are only {text} travel as bare strings.
//  3. Glyph snapshots leave the JSON: their metadata becomes a short `$g`
//     list (just the char when size/font/version are the defaults) and their
//     cells go to a binary tail after a 0x00 separator (JSON text never
//     contains a raw NUL), quantized to 16 levels (0..15, one byte per cell).
//     The quantizer keeps the mapper's lit threshold (v<=0.05 stays dark,
//     anything brighter stays lit), so recipients light exactly the sender's
//     windows; brightness error is at most 1/30.
//  4. deflate-raw (no gzip header/trailer) + base64url.
// Decoding rebuilds a canonical ShowConfig and runs the same validation as
// every other path. "gz." and "raw." links keep decoding as before.
const V2_BASE:Readonly<Record<string,unknown>>=Object.freeze({schemaVersion:1,rendererVersion:"0.4.0",glyphVersion:"embedded-16-v1",seed:20261129,title:"我想你了",scenes:[{text:"我"},{text:"想"},{text:"你"},{text:"了"},{text:"♡"}],theme:"midnight-gold",city:{layout:"skyline",buildingCount:18},typography:{matrixSize:16,letterSpacing:2,lineSpacing:2},lighting:{brightness:1,glow:0.8,ambient:0.35},weather:{kind:"auto",intensity:0},camera:{mode:"auto"},playback:{mode:"per-char",loop:true,enterMs:900,holdMs:1400,exitMs:700,speed:1,preset:"romantic-letter",enter:"random-converge",hold:"breathe",exit:"fade",segmentSeparator:"",scrollDirection:"rtl",lowMotion:false},aspectRatio:"16:9"});
const V2_FONT="wv-sans-v1";
const V2_LEVELS=15;
const plain=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function diffFrom(base:Record<string,unknown>,cur:Record<string,unknown>):Record<string,unknown>{
 const out:Record<string,unknown>={};
 for(const k of Object.keys(cur)){ const b=base[k],c=cur[k]; if(c===undefined)continue;
  if(plain(b)&&plain(c)){ const d=diffFrom(b,c); if(Object.keys(d).length)out[k]=d; }
  else if(!same(b,c))out[k]=c; }
 for(const k of Object.keys(base)) if(cur[k]===undefined)out[k]=null;
 return out;
}
function applyDiff(base:Record<string,unknown>,diff:Record<string,unknown>):Record<string,unknown>{
 const out:Record<string,unknown>=JSON.parse(JSON.stringify(base));
 for(const k of Object.keys(diff)){ if(k==="__proto__")continue; const d=diff[k],b=out[k];
  if(d===null)delete out[k];
  else if(plain(b)&&plain(d))out[k]=applyDiff(b,d);
  else out[k]=d; }
 return out;
}
const quantize=(v:number)=>v<=0.05?0:Math.max(1,Math.min(V2_LEVELS,Math.round(v*V2_LEVELS)));
const dequantize=(q:number)=>Math.round((q/V2_LEVELS)*1000)/1000;
function packV2(cfg:ShowConfig):Uint8Array{
 const {glyphSnapshots,...rest}=cfg;
 const diff=diffFrom(V2_BASE as Record<string,unknown>,rest as unknown as Record<string,unknown>);
 if(Array.isArray(diff.scenes))diff.scenes=(diff.scenes as Record<string,unknown>[]).map(s=>Object.keys(s).length===1&&typeof s.text==="string"?s.text:s);
 const cells:number[]=[];
 if(glyphSnapshots?.length){
  const size=cfg.typography.matrixSize;
  diff.$g=glyphSnapshots.map(s=>{
   for(const v of s.data)cells.push(quantize(v));
   if(s.size===size&&s.width===size&&s.height===size&&s.fontId===V2_FONT&&s.glyphVersion===cfg.glyphVersion)return s.char;
   return {c:s.char,s:s.size,f:s.fontId,v:s.glyphVersion,w:s.width,h:s.height};
  });
 }
 const json=new TextEncoder().encode(JSON.stringify(diff));
 if(!cells.length)return json;
 const out=new Uint8Array(json.length+1+cells.length); out.set(json,0); out.set(cells,json.length+1);
 return out;
}
function unpackV2(bytes:Uint8Array):unknown{
 const nul=bytes.indexOf(0);
 const json=nul<0?bytes:bytes.subarray(0,nul);
 const tail=nul<0?new Uint8Array(0):bytes.subarray(nul+1);
 const diff=JSON.parse(new TextDecoder().decode(json)) as unknown;
 if(!plain(diff))throw new Error("invalid payload");
 const metas=diff.$g; delete diff.$g;
 if(Array.isArray(diff.scenes))diff.scenes=diff.scenes.map(s=>typeof s==="string"?{text:s}:s);
 const cfg=applyDiff(V2_BASE as Record<string,unknown>,diff);
 if(metas===undefined){ if(tail.length)throw new Error("invalid glyph data"); return cfg; }
 if(!Array.isArray(metas)||metas.length>64)throw new Error("invalid glyph snapshots");
 const typo=cfg.typography as Record<string,unknown>|undefined;
 const size=typo&&typeof typo.matrixSize==="number"?typo.matrixSize:16;
 let off=0;
 cfg.glyphSnapshots=metas.map(m=>{
  const r:Record<string,unknown>=typeof m==="string"?{c:m,s:size,f:V2_FONT,v:cfg.glyphVersion,w:size,h:size}:plain(m)?m:{};
  const w=r.w,h=r.h;
  if(!(typeof w==="number"&&typeof h==="number"&&Number.isInteger(w)&&Number.isInteger(h)&&w>=1&&h>=1&&w<=48&&h<=48))throw new Error("invalid glyph snapshot entry");
  const n=w*h; if(off+n>tail.length)throw new Error("invalid glyph data");
  const data=Array.from(tail.subarray(off,off+n),q=>{ if(q>V2_LEVELS)throw new Error("invalid glyph data"); return dequantize(q); });
  off+=n;
  return {char:r.c,size:r.s,fontId:r.f,glyphVersion:r.v,width:w,height:h,data};
 });
 if(off!==tail.length)throw new Error("invalid glyph data");
 return cfg;
}
async function pipeBytes(bytes:Uint8Array,stream:CompressionStream|DecompressionStream):Promise<Uint8Array>{
 return new Uint8Array(await new Response(new Blob([bytes as any]).stream().pipeThrough(stream)).arrayBuffer());
}
// Prefixes, newest first: "n." / "m." = v4 byte stream against the letter
// base (binary.ts), raw or deflate-raw, decode only for now; "b." / "d." =
// v3 numeric byte stream; "z." = v2 JSON diff; "gz." / "raw." = v1 JSON.
// The encoder builds every v3/v2 candidate and ships the shortest.
export async function encodeShowConfig(cfg:ShowConfig):Promise<string>{
 const v=validateShowConfig(cfg); if(!v.ok)throw new Error(v.errors.join("; "));
 const legacy=new TextEncoder().encode(JSON.stringify(packSnapshots(v.config)));
 if(legacy.length>MAX_DECODED)throw new Error("decoded too large");
 const candidates:string[]=[];
 const bin=packBinary(v.config);
 if(bin&&bin.length<=MAX_DECODED){
  candidates.push("b."+b64urlEncode(bin));
  if(typeof CompressionStream!=="undefined"){ try{ candidates.push("d."+b64urlEncode(await pipeBytes(bin,new CompressionStream("deflate-raw")))); }catch{} }
 }
 if(typeof CompressionStream!=="undefined"){
  try{ const body=packV2(v.config); if(body.length<=MAX_DECODED)candidates.push("z."+b64urlEncode(await pipeBytes(body,new CompressionStream("deflate-raw")))); }catch{}
  if(!candidates.length){ try{ candidates.push("gz."+b64urlEncode(await pipeBytes(legacy,new CompressionStream("gzip")))); }catch{} }
 }
 const best=candidates.filter(c=>c.length<=MAX_ENCODED).sort((a,b)=>a.length-b.length)[0];
 return best??"raw."+b64urlEncode(legacy);
}
export async function decodeShowConfig(str:string):Promise<ShowConfig>{
 if(str.length>MAX_ENCODED) throw new Error("encoded too large");
 const [prefix,payload]=str.includes(".")?[str.slice(0,str.indexOf(".")),str.slice(str.indexOf(".")+1)]:["raw",str];
 if(!["gz","raw","z","b","d","n","m"].includes(prefix!))throw new Error("unsupported encoding");
 let bytes=b64urlDecode(payload!);
 if(prefix==="gz"||prefix==="z"||prefix==="d"||prefix==="m"){ if(typeof DecompressionStream==="undefined") throw new Error("compression unsupported"); const ds=new DecompressionStream(prefix==="gz"?"gzip":"deflate-raw"); bytes=await readBounded(new Blob([bytes as any]).stream().pipeThrough(ds)); }
 if(bytes.length>MAX_DECODED) throw new Error("decoded too large");
 const obj=prefix==="b"||prefix==="d"?unpackBinary(bytes):prefix==="n"||prefix==="m"?unpackBinary(bytes,V4):prefix==="z"?unpackV2(bytes):unpackSnapshots(JSON.parse(new TextDecoder().decode(bytes)));
 const v=validateShowConfig(obj); if(!v.ok) throw new Error(v.errors.join("; ")); return v.config;
}
