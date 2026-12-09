// U16 acceptance: firework evidence summary and the numeric limits that make
// the acceptance run exit nonzero. Pure functions, covered by
// tests/u16-firework-gate-regression.mjs.
//
// Limits (applied to every measured HEAD film; the entry side is reported
// for comparison only, since the entry is not expected to meet U16c):
// - flashes per second <= 3 (WCAG-style count, per 6x6 tile);
// - reduced motion: 0 explicit flash starts and 0 rocket frames;
// - registered holds (U16c): every spark on its target dot (error <= 1e-6
//   dot pitch) with 90-100% of authored ink;
// - settled word inside the frame and above the roofs under it (clearance > 0).
// The largest tile step outside flashes has no documented limit: reported for
// manual review, never a failure.
export const FIREWORK_LIMITS = Object.freeze({
  maxFlashesPerSecond: 3,
  reducedMotionFlashStarts: 0,
  reducedMotionRocketFrames: 0,
  maxRegistrationError: 1e-6,
  minInk: 0.9 - 1e-6,
  maxInk: 1 + 1e-6,
  minClearancePx: 0,
});

const filmName = (f) => `${f.theme}|${f.aspect}|${f.lowMotion ? "reduced" : "normal"}`;

/** Distinct failure records for one measured HEAD film. */
export function fireworkLimitFailures(film, limits = FIREWORK_LIMITS) {
  const m = film.head, out = [];
  const fail = (status, detail) => out.push({ side: "head", film: filmName(film), status, detail });
  if (!(m.flashesPerSecond <= limits.maxFlashesPerSecond)) fail("flash-rate-exceeded", { flashesPerSecond: m.flashesPerSecond, limit: limits.maxFlashesPerSecond });
  if (film.lowMotion) {
    if (m.flashStarts !== limits.reducedMotionFlashStarts) fail("reduced-motion-flash", { flashStarts: m.flashStarts });
    if (m.rocketFrames !== limits.reducedMotionRocketFrames) fail("reduced-motion-rocket", { rocketFrames: m.rocketFrames });
  }
  const r = m.registration;
  if (r?.status === "registered") {
    if (!(r.maxError <= limits.maxRegistrationError)) fail("registration-error", { maxError: r.maxError, limit: limits.maxRegistrationError });
    if (!(r.minInk >= limits.minInk) || !(r.maxInk <= limits.maxInk)) fail("hold-ink-out-of-range", { minInk: r.minInk, maxInk: r.maxInk });
  }
  if (!film.lowMotion && r?.status === "registered") {
    const c = m.clearance;
    if (!c) fail("clearance-missing");
    else if (!(c.topPx > limits.minClearancePx) || !(c.roofPx > limits.minClearancePx) || !(c.sidePx > limits.minClearancePx)) fail("clearance-violated", c);
  }
  return out;
}

// Firework evidence with explicit denominators. A missing film, a target
// spark count mismatch or a HEAD value outside FIREWORK_LIMITS is a failure,
// never a zero that looks like a pass.
export function fireworkSummary(films, limits = FIREWORK_LIMITS) {
  const out = { expected: films.length, limits, perSide: {}, failures: [] };
  for (const side of ["base", "head"]) {
    const measured = films.filter((f) => f[side]?.status === "measured");
    for (const f of films) if (f[side]?.status !== "measured") out.failures.push({ side, film: filmName(f), status: f[side]?.status ?? "absent" });
    const normal = measured.filter((f) => !f.lowMotion), reduced = measured.filter((f) => f.lowMotion);
    const regs = measured.map((f) => f[side].registration);
    const byStatus = regs.reduce((o, r) => (o[r.status] = (o[r.status] ?? 0) + 1, o), {});
    for (const f of measured) if (f[side].registration.status.startsWith("failed")) out.failures.push({ side, film: filmName(f), status: f[side].registration.status, detail: f[side].registration });
    if (side === "head") for (const f of measured) out.failures.push(...fireworkLimitFailures(f, limits));
    const ok = regs.filter((r) => r.status === "registered");
    const max = (v) => (v.length ? Math.max(...v) : null), min = (v) => (v.length ? Math.min(...v) : null);
    const clear = normal.map((f) => f[side].clearance).filter(Boolean);
    out.perSide[side] = {
      measured: { normal: normal.length, reduced: reduced.length, of: films.length },
      maxFlashesPerSecond: { value: max(measured.map((f) => f[side].flashesPerSecond)), films: measured.length },
      normalFlashStarts: { value: normal.reduce((n, f) => n + f[side].flashStarts, 0), films: normal.length },
      reducedMotionFlashStarts: { value: reduced.reduce((n, f) => n + f[side].flashStarts, 0), films: reduced.length },
      reducedMotionRocketFrames: { value: reduced.reduce((n, f) => n + f[side].rocketFrames, 0), films: reduced.length },
      maxTileStepOutsideFlash: { value: max(normal.map((f) => f[side].maxTileStepOutsideFlash)), films: normal.length, verdict: "manual review" },
      registration: { byStatus, registeredFilms: ok.length, of: measured.length, dots: ok.reduce((n, r) => n + r.dots, 0),
        maxError: max(ok.map((r) => r.maxError)), minInk: min(ok.map((r) => r.minInk)), maxInk: max(ok.map((r) => r.maxInk)) },
      clearance: { films: clear.length, minTopPx: min(clear.map((c) => c.topPx)), minRoofPx: min(clear.map((c) => c.roofPx)), minSidePx: min(clear.map((c) => c.sidePx)) },
    };
  }
  return out;
}
