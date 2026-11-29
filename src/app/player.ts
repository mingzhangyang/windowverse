import {createDefaultShowConfig,type ShowConfig} from "../engine/config/showConfig";
import {GlyphRasterizer} from "../engine/glyph/glyph"; import {CityGenerator} from "../engine/city/city"; import {FacadeMapper} from "../engine/mapping/mapper"; import {phaseAt} from "../engine/animation/timeline"; import {CanvasRenderer} from "../engine/renderer/renderer";
export function startPlayer(canvas:HTMLCanvasElement, initial:ShowConfig){
 let cfg=initial; let playing=false; let start=performance.now(); let pausedAt=0; let pending:number|null=null; const renderer=new CanvasRenderer(canvas);
 function schedule(){if(playing&&pending===null)pending=requestAnimationFrame(frame);}
 function frame(now:number){ pending=null; if(!playing)return; const elapsed=Math.max(0,now-start); const tl={enterMs:cfg.playback.enterMs,holdMs:cfg.playback.holdMs,exitMs:cfg.playback.exitMs,sceneCount:cfg.scenes.length,loop:cfg.playback.loop}; const ph=phaseAt(elapsed,tl); const scene=cfg.scenes[ph.sceneIndex]!; const glyphs=new GlyphRasterizer().rasterize(scene.text,cfg.typography.matrixSize); const city=new CityGenerator().generate(cfg.seed,cfg.city.buildingCount); // M0: single glyph per scene fits; for multi-char scene, per-char fallback slices
   const single=glyphs.length===1?glyphs:[glyphs[0]!]; const mapped=new FacadeMapper().map(city,single,{letterSpacing:cfg.typography.letterSpacing}); renderer.render(city,mapped,ph.intensity,elapsed); schedule(); }
 return{ play(){if(playing)return;playing=true; start=performance.now()-pausedAt; schedule();}, pause(){if(!playing)return;playing=false; pausedAt=performance.now()-start;if(pending!==null){cancelAnimationFrame(pending);pending=null;}}, replay(){pausedAt=0; start=performance.now(); playing=true; schedule();}, setConfig(c:ShowConfig){cfg=c;} };
}
export {createDefaultShowConfig};
