// U26f · Incremental pane-light atlas (the U26e scheme).
//
// Only this frame's lit panes and last frame's survivors are visited. RGB
// holds the lamp colour; alpha bit 7 marks text, the low seven bits hold
// brightness: text linearly, rooms as sqrt(brightness) × roomScale so the
// prologue's 1.38 peak fits with extra precision near black. `first`/`end`
// bound the atlas rows that changed; an identical frame uploads nothing.
import type { FrameResult } from "../../src/engine/renderer/renderer";
import { hexToRgb } from "../../src/engine/renderer/renderMath";
import { atlasWidth } from "./world";

export const roomScale = 100;

export class Lights {
  readonly bytes: Uint8Array;
  private readonly colors = new Map<string, number[]>();
  private readonly active: Uint32Array;
  private readonly seen: Uint8Array;
  private count = 0;
  first = 0;
  end = 0;

  constructor(readonly indices: ReadonlyMap<string, number>) {
    const size = indices.size;
    this.bytes = new Uint8Array(Math.max(1, Math.ceil(size / atlasWidth)) * atlasWidth * 4);
    this.active = new Uint32Array(size);
    this.seen = new Uint8Array(size);
  }

  get rows(): number { return this.bytes.length / (atlasWidth * 4); }

  update(frame: FrameResult): void {
    let lo = this.indices.size, hi = -1;
    const data = this.bytes;
    for (const [key, lamp] of frame.lit) {
      const i = this.indices.get(key);
      if (i === undefined || lamp.brightness <= 0) continue;
      let rgb = this.colors.get(lamp.color);
      if (!rgb) this.colors.set(lamp.color, rgb = hexToRgb(lamp.color));
      const j = i * 4;
      const level = lamp.isText ? lamp.brightness * 127 : Math.sqrt(lamp.brightness) * roomScale;
      const a = (lamp.isText ? 128 : 0) + Math.max(1, Math.min(127, Math.round(level)));
      if (!data[j + 3]) this.active[this.count++] = i;
      this.seen[i] = 1;
      if (data[j] === rgb[0] && data[j + 1] === rgb[1] && data[j + 2] === rgb[2] && data[j + 3] === a) continue;
      data[j] = rgb[0]!; data[j + 1] = rgb[1]!; data[j + 2] = rgb[2]!; data[j + 3] = a;
      lo = Math.min(lo, i); hi = Math.max(hi, i);
    }
    let kept = 0;
    for (let k = 0; k < this.count; k++) {
      const i = this.active[k]!;
      if (this.seen[i]) {
        this.active[kept++] = i;
        this.seen[i] = 0;
      } else {
        data[i * 4 + 3] = 0;
        lo = Math.min(lo, i); hi = Math.max(hi, i);
      }
    }
    this.count = kept;
    this.first = hi < 0 ? 0 : Math.floor(lo / atlasWidth);
    this.end = hi < 0 ? 0 : Math.floor(hi / atlasWidth) + 1;
  }
}
