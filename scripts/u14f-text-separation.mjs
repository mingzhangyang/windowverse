// Test-only measurement on composited pixels, not a renderer or art change.
const luma=(pixels,i)=>.2126*pixels[i*4]+.7152*pixels[i*4+1]+.0722*pixels[i*4+2];
const directions=[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
const percentile=(values,p)=>values.sort((a,b)=>a-b)[Math.max(0,Math.ceil(values.length*p)-1)];

export function sampleTextSeparation(pixels,width,height,geom,lit,cam){
  const scale=1+(cam.zoom-1)*.6;
  const x=v=>width/2+(v-width/2)*scale+cam.panX*width*.6;
  const y=v=>geom.horizon+(v-geom.horizon)*scale+cam.panY*height*.6;
  const rect=g=>({x:x(g.x),y:y(g.y),w:g.w*scale,h:g.h*scale});
  const inFrame=(x,y)=>x>=0&&x<width&&y>=0&&y<height;
  const inside=(x,y,r)=>x+.5>=r.x&&x+.5<r.x+r.w&&y+.5>=r.y&&y+.5<r.y+r.h;
  const mask=new Uint8Array(width*height),panes=new Map(),samples=new Map();
  // Exclude BOTH text and ambient light bodies, including subpixel panes.
  // Their spill into nearby unlit pixels intentionally remains in the metric.
  for(const [key,window] of lit){
    if(window.isText)samples.set(key,null);
    const g=geom.winGeom.get(key);if(!g)continue;
    const r=rect(g);panes.set(key,r);
    for(let py=Math.max(0,Math.floor(r.y));py<Math.min(height,Math.ceil(r.y+r.h));py++){
      for(let px=Math.max(0,Math.floor(r.x));px<Math.min(width,Math.ceil(r.x+r.w));px++)mask[py*width+px]=1;
    }
  }
  for(const key of samples.keys()){
    const r=panes.get(key),building=geom.buildingRects.get(key.slice(0,key.indexOf(":")));
    if(!r||!building)continue;
    const facade=rect({x:building.x,y:building.top,w:building.w,h:building.h});
    const cx=Math.floor(r.x+r.w/2),cy=Math.floor(r.y+r.h/2);
    if(!inFrame(cx,cy))continue;
    const background=[];
    // First unlit facade pixel on each ray; do not substitute sky, distant
    // dark pixels, another tower, or a clamped edge for a missing sample.
    const limit=Math.max(3,Math.ceil(2.5*Math.max(r.w,r.h)));
    for(const [dx,dy] of directions){
      for(let d=1;d<=limit;d++){
        const px=cx+dx*d,py=cy+dy*d;
        if(!inFrame(px,py)||!inside(px,py,facade))break;
        const i=py*width+px;
        if(mask[i])continue;
        background.push(luma(pixels,i));break;
      }
    }
    if(!background.length)continue;
    // Upper quartile resists one bright outlier without hiding a bright facade.
    const center=luma(pixels,cy*width+cx),local=percentile(background,.75);
    samples.set(key,{center,background:local,separation:center-local,backgroundSamples:background.length});
  }
  return samples;
}

export function compareTextSeparation(before,after){
  const keys=new Set([...before.keys(),...after.keys()]),missing=[],severe=[],losses=[];
  for(const key of keys){
    const a=before.get(key),b=after.get(key);
    if(!a||!b){missing.push(key);continue;}
    const loss=a.separation-b.separation;
    // Baseline-relative loss, with an absolute allowance for dim/fading panes.
    // P90 catches distributed regressions; a separate per-pane cap catches
    // isolated severe losses even when the percentile is unaffected.
    losses.push(loss/Math.max(6,.10*Math.max(0,a.separation)));
    if(loss>Math.max(12,.25*Math.max(0,a.separation)))severe.push({key,before:a.separation,after:b.separation});
  }
  const p90Loss=losses.length?percentile(losses,.90):null;
  const ok=!missing.length&&!severe.length&&(p90Loss===null||p90Loss<=1);
  return {ok,status:keys.size?(missing.length?"missing-samples":"compared"):"no-text-panes",expected:keys.size,compared:losses.length,missing,severe,p90Loss};
}
