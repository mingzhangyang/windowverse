/** Squared distance from every cell to the nearest set one (Felzenszwalb and
 *  Huttenlocher). Also run by scripts/bake-keepsakes.mjs. */
export function distances(on: ArrayLike<number>, w: number, h: number): Float64Array {
  const f = Float64Array.from(on, (v) => v ? 0 : 1e12);
  const line = (n: number, at: number, step: number) => {
    const g = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) g[i] = f[at + i * step]!;
    let k = 0;
    z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < n; q++) {
      let s: number;
      do { const p = v[k]!; s = (g[q]! + q * q - g[p]! - p * p) / (2 * q - 2 * p); } while (s <= z[k]! && --k > -1);
      v[++k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < n; q++) { while (z[j + 1]! < q) j++; f[at + q * step] = (q - v[j]!) ** 2 + g[v[j]!]!; }
  };
  for (let x = 0; x < w; x++) line(h, x, w);
  for (let y = 0; y < h; y++) line(w, y * w, 1);
  return f;
}
