import {validateShowConfig,type ShowConfig} from "../../engine/config/showConfig";
import type {GlyphSnapshot} from "../../engine/glyph/glyph";
import {BASE,dequantize,FONT_ID,LEVELS,packBinary,unpackBinary,V4} from "./binary";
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
// byte per cell (preserving the mapper's 0.05 lit threshold) and
// base64url-packed as `data64`; decoding restores the canonical shape
// before validation. Links without snapshots (M0–M4) are untouched, and a
// raw `data` array is still accepted on decode for robustness.
type WireSnapshot=Omit<GlyphSnapshot,"data">&{data64:string};
function packSnapshots(cfg:ShowConfig):unknown{
 if(!cfg.glyphSnapshots?.length)return cfg;
 const snaps:WireSnapshot[]=cfg.glyphSnapshots.map(s=>{
  const bytes=new Uint8Array(s.data.length);
  for(let i=0;i<s.data.length;i++){
   const v=Math.min(1,Math.max(0,s.data[i]!));
   // Byte 13 decodes to 0.051, so a dark cell must never round up to it.
   bytes[i]=Math.min(v<=0.05?12:255,Math.round(v*255));
  }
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
// --- Compact wire format "z." (share-link v2), decode only -----------------
// Old links squeezed the payload as:
//  1. JSON diff against a FROZEN base config (the v3 BASE, never edit it;
//     old links would change meaning). Keys equal to the base are dropped,
//     `null` deletes a base key, plain objects recurse, everything else
//     (arrays, primitives) is replaced wholesale.
//  2. Scenes that are only {text} travel as bare strings.
//  3. Glyph snapshots leave the JSON: their metadata becomes a short `$g`
//     list (just the char when size/font/version are the defaults) and their
//     cells go to a binary tail after a 0x00 separator (JSON text never
//     contains a raw NUL), quantized to 16 levels like v3.
//  4. deflate-raw (no gzip header/trailer) + base64url.
// Decoding rebuilds a canonical ShowConfig and runs the same validation as
// every other path. The encoder stopped writing "z." with share-link v4:
// v3/v4 now carry every field the app writes (U23 letters fell back to
// "z." before), and anything else falls back to "gz.".
const plain=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
function applyDiff(base:Record<string,unknown>,diff:Record<string,unknown>):Record<string,unknown>{
 const out:Record<string,unknown>=JSON.parse(JSON.stringify(base));
 for(const k of Object.keys(diff)){ if(k==="__proto__")continue; const d=diff[k],b=out[k];
  if(d===null)delete out[k];
  else if(plain(b)&&plain(d))out[k]=applyDiff(b,d);
  else out[k]=d; }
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
 const cfg=applyDiff(BASE as Record<string,unknown>,diff);
 if(metas===undefined){ if(tail.length)throw new Error("invalid glyph data"); return cfg; }
 if(!Array.isArray(metas)||metas.length>64)throw new Error("invalid glyph snapshots");
 const typo=cfg.typography as Record<string,unknown>|undefined;
 const size=typo&&typeof typo.matrixSize==="number"?typo.matrixSize:16;
 let off=0;
 cfg.glyphSnapshots=metas.map(m=>{
  const r:Record<string,unknown>=typeof m==="string"?{c:m,s:size,f:FONT_ID,v:cfg.glyphVersion,w:size,h:size}:plain(m)?m:{};
  const w=r.w,h=r.h;
  if(!(typeof w==="number"&&typeof h==="number"&&Number.isInteger(w)&&Number.isInteger(h)&&w>=1&&h>=1&&w<=48&&h<=48))throw new Error("invalid glyph snapshot entry");
  const n=w*h; if(off+n>tail.length)throw new Error("invalid glyph data");
  const data=Array.from(tail.subarray(off,off+n),q=>{ if(q>LEVELS)throw new Error("invalid glyph data"); return dequantize(q); });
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
// base, raw or deflate-raw; "b." / "d." = v3 numeric byte stream (binary.ts);
// "z." = v2 JSON diff (decode only); "gz." / "raw." = v1 JSON. The encoder
// builds every v4/v3 candidate and ships the shortest (ties keep v3, which
// older clients still read). Only configs neither can carry exactly fall
// back to "gz.".
export async function encodeShowConfig(cfg:ShowConfig):Promise<string>{
 const v=validateShowConfig(cfg); if(!v.ok)throw new Error(v.errors.join("; "));
 const legacy=new TextEncoder().encode(JSON.stringify(packSnapshots(v.config)));
 if(legacy.length>MAX_DECODED)throw new Error("decoded too large");
 const candidates:string[]=[];
 for(const [bin,raw,deflated] of [[packBinary(v.config),"b.","d."],[packBinary(v.config,V4),"n.","m."]] as const){
  if(!bin||bin.length>MAX_DECODED)continue;
  candidates.push(raw+b64urlEncode(bin));
  if(typeof CompressionStream!=="undefined"){ try{ candidates.push(deflated+b64urlEncode(await pipeBytes(bin,new CompressionStream("deflate-raw")))); }catch{} }
 }
 if(!candidates.length&&typeof CompressionStream!=="undefined"){ try{ candidates.push("gz."+b64urlEncode(await pipeBytes(legacy,new CompressionStream("gzip")))); }catch{} }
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
