
import {validateShowConfig,type ShowConfig} from "../../engine/config/showConfig";
const MAX_DECODED=20000;
function b64urlEncode(bytes:Uint8Array){let s=""; bytes.forEach(b=>s+=String.fromCharCode(b)); return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function b64urlDecode(str:string){ const s=str.replace(/-/g,"+").replace(/_/g,"/"); const bin=atob(s.padEnd(Math.ceil(s.length/4)*4,"=")); return Uint8Array.from(bin,c=>c.charCodeAt(0)); }
export async function encodeShowConfig(cfg:ShowConfig):Promise<string>{
 const raw=new TextEncoder().encode(JSON.stringify(cfg));
 if(typeof CompressionStream!=="undefined"){ try{ const cs=new CompressionStream("gzip"); const buf=await new Response(new Blob([raw as any]).stream().pipeThrough(cs)).arrayBuffer(); return "gz."+b64urlEncode(new Uint8Array(buf)); }catch{} }
 return "raw."+b64urlEncode(raw);
}
export async function decodeShowConfig(str:string):Promise<ShowConfig>{
 if(str.length>30000) throw new Error("encoded too large");
 const [prefix,payload]=str.includes(".")?[str.slice(0,str.indexOf(".")),str.slice(str.indexOf(".")+1)]:["raw",str];
 let bytes=b64urlDecode(payload!);
 if(prefix==="gz"){ if(typeof DecompressionStream==="undefined") throw new Error("gzip unsupported"); const ds=new DecompressionStream("gzip"); bytes=new Uint8Array(await new Response(new Blob([bytes as any]).stream().pipeThrough(ds)).arrayBuffer()); }
 if(bytes.length>MAX_DECODED) throw new Error("decoded too large");
 const obj=JSON.parse(new TextDecoder().decode(bytes)); const v=validateShowConfig(obj); if(!v.ok) throw new Error(v.errors.join("; ")); return v.config;
}
