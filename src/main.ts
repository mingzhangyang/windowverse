import {startPlayer} from "./app/player"; import {createDefaultShowConfig,createTextShowConfig} from "./engine/config/showConfig"; import {encodeShowConfig,decodeShowConfig} from "./sharing/codec/codec";
const canvas=document.getElementById("stage") as HTMLCanvasElement; let cfg=createDefaultShowConfig();
async function init(){ const hash=location.hash; if(hash.includes("s=")){ try{ cfg=await decodeShowConfig(decodeURIComponent(hash.split("s=")[1]!)); document.getElementById("mode")!.textContent="Player mode · "+cfg.title; const input=document.getElementById("text") as HTMLInputElement; input.value=cfg.scenes.map(s=>s.text).join(""); }catch(e){ document.getElementById("mode")!.textContent="Invalid share link: "+(e as Error).message; } }
 const player=startPlayer(canvas,cfg); player.play();
 document.getElementById("play")!.onclick=()=>player.play(); document.getElementById("pause")!.onclick=()=>player.pause(); document.getElementById("replay")!.onclick=()=>player.replay();
 document.getElementById("share")!.onclick=async()=>{ const status=document.getElementById("status")!; try{ const text=(document.getElementById("text") as HTMLInputElement).value||"我想你了"; const c=createTextShowConfig(cfg,text); const enc=await encodeShowConfig(c); const url=`${location.origin}${location.pathname}#s=${encodeURIComponent(enc)}`; await navigator.clipboard?.writeText(url).catch(()=>{}); status.textContent=url; }catch(e){status.textContent="Cannot share: "+(e as Error).message;} };
}
init();
