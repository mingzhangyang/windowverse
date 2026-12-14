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
async function pipeBytes(bytes:Uint8Array,stream:CompressionStream|DecompressionStream):Promise<Uint8Array>{
 return new Uint8Array(await new Response(new Blob([bytes as any]).stream().pipeThrough(stream)).arrayBuffer());
}
// Prefixes: "n." / "m." = v4 byte stream against the letter base, raw or
// deflate-raw; "b." / "d." = v3 numeric byte stream (binary.ts); "gz." /
// "raw." = JSON, only for configs neither byte stream can carry exactly.
// The encoder builds every v4/v3 candidate and ships the shortest (ties keep
// v3). The v2 "z." JSON diff and unprefixed payloads are no longer read: the
// app had no users before share-link v4.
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
 const dot=str.indexOf("."); const prefix=str.slice(0,dot),payload=str.slice(dot+1);
 if(dot<0||!["gz","raw","b","d","n","m"].includes(prefix))throw new Error("unsupported encoding");
 let bytes=b64urlDecode(payload);
 if(prefix==="gz"||prefix==="d"||prefix==="m"){ if(typeof DecompressionStream==="undefined") throw new Error("compression unsupported"); const ds=new DecompressionStream(prefix==="gz"?"gzip":"deflate-raw"); bytes=await readBounded(new Blob([bytes as any]).stream().pipeThrough(ds)); }
 if(bytes.length>MAX_DECODED) throw new Error("decoded too large");
 const obj=prefix==="b"||prefix==="d"?unpackBinary(bytes):prefix==="n"||prefix==="m"?unpackBinary(bytes,V4):unpackSnapshots(JSON.parse(new TextDecoder().decode(bytes)));
 const v=validateShowConfig(obj); if(!v.ok) throw new Error(v.errors.join("; ")); return v.config;
}
