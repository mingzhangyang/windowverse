import {validateShowConfig,type ShowConfig} from "../../engine/config/showConfig";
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
export async function encodeShowConfig(cfg:ShowConfig):Promise<string>{
 const v=validateShowConfig(cfg); if(!v.ok)throw new Error(v.errors.join("; "));
 const raw=new TextEncoder().encode(JSON.stringify(v.config));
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
 const obj=JSON.parse(new TextDecoder().decode(bytes)); const v=validateShowConfig(obj); if(!v.ok) throw new Error(v.errors.join("; ")); return v.config;
}
