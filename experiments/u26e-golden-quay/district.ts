import type { City } from "../../src/engine/city/city";
import { mulberry32 } from "../../src/engine/city/city";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import { hexToRgb } from "../../src/engine/renderer/renderMath";

export const atlasWidth = 256;
export const stride = 16;
export const quayZ = 58;

// Only visit this frame's lit panes and last frame's survivors. Alpha bit 7
// distinguishes text from rooms. Unlit panes need no scatter or GL call.
export class Lights {
  readonly bytes: Uint8Array;
  private readonly colors = new Map<string, number[]>();
  private readonly active: Uint32Array;
  private readonly seen: Uint8Array;
  private count = 0;
  first = 0;
  end = 0;

  constructor(readonly indices: Map<string, number>) {
    const size = indices.size;
    this.bytes = new Uint8Array(Math.ceil(size / atlasWidth) * atlasWidth * 4);
    this.active = new Uint32Array(size);
    this.seen = new Uint8Array(size);
  }

  update(frame: FrameResult) {
    let lo = this.indices.size, hi = -1;
    const data = this.bytes;
    for (const [key, lamp] of frame.lit) {
      const i = this.indices.get(key);
      if (i === undefined) continue;
      let rgb = this.colors.get(lamp.color);
      if (!rgb) this.colors.set(lamp.color, rgb = hexToRgb(lamp.color));
      const j = i * 4;
      const a = (lamp.isText ? 128 : 0) + Math.max(1, Math.min(127, Math.round(lamp.brightness * 127)));
      if (!data[j+3]) this.active[this.count++] = i;
      this.seen[i] = 1;
      if (data[j] === rgb[0] && data[j+1] === rgb[1] && data[j+2] === rgb[2] && data[j+3] === a) continue;
      data[j] = rgb[0]!; data[j+1] = rgb[1]!; data[j+2] = rgb[2]!; data[j+3] = a;
      lo = Math.min(lo,i); hi = Math.max(hi,i);
    }
    let kept = 0;
    for (let k=0; k<this.count; k++) {
      const i = this.active[k]!;
      if (this.seen[i]) {
        this.active[kept++] = i;
        this.seen[i] = 0;
      } else {
        data[i*4+3] = 0;
        lo = Math.min(lo,i); hi = Math.max(hi,i);
      }
    }
    this.count = kept;
    this.first = hi < 0 ? 0 : lo >>> 8;
    this.end = hi < 0 ? 0 : (hi >>> 8) + 1;
  }
}

// One instanced unit cube. Coordinates are centred on the message plane in
// 720p gate units. Z increases towards the viewer, Y up from the waterfront.
export function district(city: City, geom: SceneGeom, width: number, height: number) {
  const plan = city.blueprint?.composition;
  if (!plan) throw Error("U26e 需要城市蓝图");
  const scale = 720 / height;
  const sx = geom.scaleX * scale, sy = geom.scaleY * scale;
  const boxes: number[] = [];
  const indices = new Map<string, number>();
  // centre + material, extent + parameter, grid origin + pitch, pane size + index
  function box(x:number, y:number, z:number, w:number, h:number, d:number, material:number, value=0) {
    boxes.push(x,y,z,material, w,h,d,value, 0,0,0,0, 0,0,0,0);
  }
  const setback = plan.skyline.find(p => p.role === "display")!.setback;
  for (const [i,b] of city.buildings.entries()) {
    const plot = plan.skyline[i]!;
    const rect = geom.buildingRects.get(b.id)!;
    const w = rect.w * scale, h = rect.h * scale, d = plot.footprintDepth * sx;
    const x = (rect.x - width/2)*scale + w/2, z = (setback-plot.setback)*sx - d/2;
    // Start at the UNSNAPPED origin. Rounding one origin and then adding
    // fractional pitches would shift whole columns at 1080p (U19e).
    const first = b.windows[0]!;
    const ox = geom.offsetX + (b.x+first.x)*geom.scaleX-rect.x;
    const oy = geom.horizon - (b.height-first.y)*geom.scaleY-rect.top;
    boxes.push(x,h/2,z,b.isDisplay ? 1 : 2, w,h,d,b.windowRows,
      ox*scale,oy*scale,
      (b.windowWidth+b.windowGapX)*sx,(b.windowHeight+b.windowGapY)*sy,
      first.width*sx,first.height*sy,b.windowCols,indices.size);
    for (const win of b.windows) indices.set(`${b.id}:${win.row}:${win.col}`, indices.size);
    const roof = b.decoRoof;
    if (!roof) continue;
    const tiers = roof.kind==="finial" ? [.9,.64,.4,.09] : [.86,.62,.34];
    const rise = roof.rise * sy / tiers.length;
    tiers.forEach((r,k) => {
      box(x,h+(k+.5)*rise,z,w*r,rise,d*r,3,k);
      box(x,h+(k+1)*rise,z,w*r+1.2,1.25,d*r+1.2,4,1.1);
    });
  }

  // Recede into haze. No room transforms, rooftop clutter or out-of-view
  // second bank. Far windows are a filtered pattern on each wall.
  const rnd = mulberry32("golden-quay:background");
  for (let row=0; row<3; row++) for (let i=-13; i<=13; i++) {
    const x = i*126 + 40*rnd();
    const h = 75 + (96+row*50)*rnd();
    box(x,h/2,-290-row*240,60+55*rnd(),h,80,5,rnd());
  }
  for(const side of [-1,1]) for(let i=0;i<13;i++){
    const h=82+115*rnd();
    box(side*(735+112*i),h/2,-42,76,h,98,5);
  }
  box(0,-6,-440,5400,12,996,6);
  box(0,-6,quayZ,5400,14,2,7);
  for(let x=-1420; x<1420; x+=40) {
    box(x,6,50,1,12,1,7);
    box(x,12,50,2.3,2,2.3,4,2.7);
    box(x+14,4,14,18,8,6,3,0);
  }
  // Close foreground along the camera track, below the readable region.
  for (const side of [-1,1]) {
    box(side*507,28,615,516,9,44,7);
    box(side*507,43,615,516,1.7,5,7);
    box(side*507,26,615,516,1.2,46,4,.52);
    for(let i=0; i<10; i++){
      const x = side*(252+i*48);
      box(x,16,612,5,54,9,7);
      for(let k=1;k<4;k++) box(x+side*k*12,38,615,1,12,2,7);
      box(x,52,620,1.5,56,1.5,7);
      box(x,80,620,4,6,4,4,2);
      box(x,84,620,6,1.7,6,7);
      box(x+14,33,610,3,36,3,7);
      box(x+16,60,610,26,35,19,8);
    }
  }
  return { instances:new Float32Array(boxes), lights:new Lights(indices),
    horizon: geom.horizon*scale, aspect:width/height };
}
