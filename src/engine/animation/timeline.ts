
export type Phase="enter"|"hold"|"exit"|"done";
export const easeOutCubic=(t:number)=>1-Math.pow(1-t,3); export const easeInOut=(t:number)=>t<0.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
export interface TimelineConfig{enterMs:number;holdMs:number;exitMs:number;sceneCount:number;loop:boolean}
export function sceneDuration(c:TimelineConfig){return c.enterMs+c.holdMs+c.exitMs}
export function phaseAt(timeMs:number,c:TimelineConfig):{sceneIndex:number;phase:Phase;progress:number;intensity:number}{
 const dur=sceneDuration(c); const total=dur*c.sceneCount; let t=timeMs; if(c.loop&&total>0)t=((timeMs%total)+total)%total; else if(t>=total)return{sceneIndex:c.sceneCount-1,phase:"done",progress:1,intensity:0};
 const sceneIndex=Math.floor(t/dur); const local=t-sceneIndex*dur;
 if(local<c.enterMs){const p=local/c.enterMs; return{sceneIndex,phase:"enter",progress:p,intensity:easeOutCubic(p)}}
 if(local<c.enterMs+c.holdMs){const p=(local-c.enterMs)/c.holdMs; return{sceneIndex,phase:"hold",progress:p,intensity:0.92+0.08*Math.sin(p*Math.PI*2)}}
 const p=(local-c.enterMs-c.holdMs)/c.exitMs; return{sceneIndex,phase:"exit",progress:p,intensity:1-easeInOut(p)};
}
// Morph (M2, implemented in animation/animator.ts): morph preserves windows
// lit in both glyphs; only differing windows transition. This glyph-matrix
// helper remains for quick counts; the facade-level analyzeMorph /
// morphPlacements in animator.ts are the real implementation.
export function morphSharedCount(a:number[][],b:number[][]){let n=0; for(let y=0;y<Math.min(a.length,b.length);y++)for(let x=0;x<Math.min(a[y]!.length,b[y]!.length);x++) if(a[y]![x]!>0.1&&b[y]![x]!>0.1)n++; return n;}
