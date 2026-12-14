/** Consume only results from a continuous GPU clock window. A disjoint
 * invalidates even queries that are not ready yet, plus the cached result. */
export function pollTimerQueries(
  gl: WebGL2RenderingContext,
  timer: { GPU_DISJOINT_EXT: number },
  queries: WebGLQuery[],
  ms: number | null,
  stale = false,
): { ms: number | null; disjoint: boolean } {
  const disjoint = Boolean(gl.getParameter(timer.GPU_DISJOINT_EXT));
  if (disjoint || stale) {
    for (const q of queries.splice(0)) gl.deleteQuery(q);
    return { ms: null, disjoint };
  }
  while (queries.length) {
    const q = queries[0]!;
    if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
    ms = (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
    gl.deleteQuery(q);
    queries.shift();
  }
  return { ms, disjoint };
}
