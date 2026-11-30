import {validateShowConfig,type ShowConfig} from "../../engine/config/showConfig";
import type {GlyphSnapshot} from "../../engine/glyph/glyph";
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
export async function encodeShowConfig(cfg:ShowConfig):Promise<string>{
 const v=validateShowConfig(cfg); if(!v.ok)throw new Error(v.errors.join("; "));
 const raw=new TextEncoder().encode(JSON.stringify(packSnapshots(v.config)));
 if(raw.length>MAX_DECODED)throw new Error("decoded too large");
 if(typeof CompressionStream!=="undefined"){ try{ const cs=new CompressionStream("gzip"); const buf=await new Response(new Blob([raw as any]).stream().pipeThrough(cs)).arrayBuffer(); const encoded="gz."+b64urlEncode(new Uint8Array(buf)); if(encoded.length<=MAX_ENCODED)return encoded; }catch{} }
 return "raw."+b64urlEncode(raw);
}
export async function decodeShowConfig(str:string):Promise<ShowConfig>{
 if(str.length>MAX_ENCODED) throw new Error("encoded too large");
 const [prefix,payload]=str.includes(".")?[str.slice(0,str.indexOf(".")),str.slice(str.indexOf(".")+1)]:["raw",str];
 if(prefix!=="gz"&&prefix!=="raw")throw new Error("unsupported encoding");
 let bytes=b64urlDecode(payload!);
 if(prefix==="gz"){ if(typeof DecompressionStream==="undefined") throw new Error("gzip unsupported"); const ds=new DecompressionStream("gzip"); bytes=await readBounded(new Blob([bytes as any]).stream().pipeThrough(ds)); }
 if(bytes.length>MAX_DECODED) throw new Error("decoded too large");
 const obj=JSON.parse(new TextDecoder().decode(bytes)); const v=validateShowConfig(unpackSnapshots(obj)); if(!v.ok) throw new Error(v.errors.join("; ")); return v.config;
}
