import { describe, expect, it } from "vitest";
import { createCanvas } from "@napi-rs/canvas";
import { architectureLight, facadeSheen, LIGHTING_PROFILES, noirLight, spillExposure } from "../../src/engine/renderer/lighting";
import { getTheme, THEMES } from "../../src/engine/themes/themes";
import { paintNoirVolume } from "../../src/engine/renderer/noirArchitecturePainter";

describe("U14c directional architectural light",()=>{
  it("uses bounded independent theme fields without mutating materials or emission",()=>{
    expect(new Set(Object.values(LIGHTING_PROFILES).map(p=>JSON.stringify(p))).size).toBe(8);
    for(const theme of THEMES){
      const before=JSON.stringify(theme);
      const key=theme.moon.visible?theme.moon.x:LIGHTING_PROFILES[theme.id].keyX;
      for(const mat of ["glass","metal","concrete"] as const){
        const left=architectureLight(theme,mat,key-.12,false),right=architectureLight(theme,mat,key+.12,false);
        expect(left.right).toBe(true);expect(right.right).toBe(false);
        expect(left.sideShadow).toBeLessThan(right.sideShadow);
        expect(left.sideRim).toBeGreaterThan(right.sideRim);
        for(const x of [-.2,0,.25,.5,.75,1,1.2]){
          const a=architectureLight(theme,mat,x,false),d=architectureLight(theme,mat,x,true);
          expect(architectureLight(theme,mat,x,false)).toEqual(a);
          for(const hex of [a.top,a.bottom,a.side,a.roof,d.top,d.bottom,d.side,d.roof])expect(hex).toMatch(/^#[0-9a-f]{6}$/);
          for(const v of [a.sheen,a.shadow,a.sideShadow,a.sideRim,a.roofRim])expect(v).toBeGreaterThanOrEqual(0);
          expect(a.sheen).toBeLessThanOrEqual(.2);
          expect(a.shadow).toBeLessThanOrEqual(.3);
          expect(a.sideShadow).toBeLessThanOrEqual(.48);
          expect(a.sideRim).toBeLessThanOrEqual(.44+1e-9);
          expect(a.roofRim).toBeLessThanOrEqual(.66+1e-9);
          expect(d.sheen).toBeLessThan(a.sheen);
        }
      }
      expect(spillExposure(theme)).toBeGreaterThan(0);
      expect(spillExposure(theme)).toBeLessThanOrEqual(1);
      expect(JSON.stringify(theme)).toBe(before);
    }
  });
  it("responds to the actual moon position and distinguishes material response",()=>{
    const t=getTheme("moonlit-city"),p=t.moon.x;
    const glass=architectureLight(t,"glass",p,false),metal=architectureLight(t,"metal",p,false),concrete=architectureLight(t,"concrete",p,false);
    expect(glass.sheen).toBeGreaterThan(metal.sheen);
    expect(metal.sheen).toBeGreaterThan(concrete.sheen);
    expect(glass.sheen).toBeGreaterThan(architectureLight(t,"glass",0,false).sheen);
    expect(architectureLight({...t,moon:{...t.moon,x:.1}},"glass",.5,false).right).toBe(false);
    expect(architectureLight({...t,moon:{...t.moon,x:.9}},"glass",.5,false).right).toBe(true);
  });
  it("renders a real directional plane that turns with the light source",()=>{
    const t=getTheme("moonlit-city");
    const paint=(key:number)=>{
      const c=createCanvas(100,32),ctx=c.getContext("2d");
      ctx.fillStyle="#242424";ctx.fillRect(0,0,100,32);
      const light=architectureLight({...t,moon:{...t.moon,x:key}},"glass",.5,false);
      ctx.fillStyle=facadeSheen(ctx as unknown as CanvasRenderingContext2D,0,0,100,32,light) as never;ctx.fillRect(0,0,100,32);
      const sample=(x:number)=>{const d=ctx.getImageData(x,15,1,1).data;return d[0]!+d[1]!+d[2]!};
      return [sample(8),sample(91)];
    };
    const [l,r]=paint(.1),[l2,r2]=paint(.9);
    expect(l!).toBeGreaterThan(r!);expect(r2!).toBeGreaterThan(l2!);
  });
  it("keeps Noir neutral and within its original silhouette and text margins",()=>{
    for(const display of [false,true])for(const center of [0,.5,1]){
      const light=noirLight(center,display,true);
      for(const hex of [light.body,light.plane,light.accent]){
        const v=hex.slice(1,3);expect(hex).toBe("#"+v.repeat(3));expect(parseInt(v,16)).toBeLessThanOrEqual(28);
      }
      const c=createCanvas(100,100),ctx=c.getContext("2d");
      paintNoirVolume(ctx as unknown as CanvasRenderingContext2D,{x:10,top:10,w:80,h:80},display,"monolith",1,1,4,5,light);
      const d=ctx.getImageData(0,0,100,100).data;let outside=0,inside=0;
      for(let y=0;y<100;y++)for(let x=0;x<100;x++){
        const j=(y*100+x)*4;if(!d[j+3])continue;
        expect(d[j]).toBe(d[j+1]);expect(d[j+1]).toBe(d[j+2]);
        if(x>=10&&x<90&&y>=10&&y<90)inside++;else outside++;
      }
      expect(inside).toBe(6400);expect(outside).toBe(0);
    }
  });
});
