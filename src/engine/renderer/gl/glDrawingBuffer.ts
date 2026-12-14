/** Keep the shared drawing buffer big enough for each renderer's next copy.
 *  Only a scene whose own pixel demand has halved may trim it: alternating
 *  a small preview with a large stage must not reallocate every frame.
 *  Track a per-scene high-water mark so gradual resizing can also release it. */
export function fitGlDrawingBuffer(w: number, h: number, bufferW: number, bufferH: number, scenePeak: number) {
  const pixels = w * h;
  const reduced = pixels * 2 <= scenePeak;
  const trim = reduced && pixels * 2 <= bufferW * bufferH;
  return {
    w: trim ? w : Math.max(w, bufferW),
    h: trim ? h : Math.max(h, bufferH),
    scenePeak: reduced ? pixels : Math.max(pixels, scenePeak),
  };
}
