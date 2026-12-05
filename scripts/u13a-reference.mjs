// Fixed U13a engine and benchmark protocol, not a rolling PR baseline.
// Acceptance is pending physical-device evidence; do not advance this SHA
// after acceptance. If the engine changes before acceptance, pin it once then.
export const U13A_REFERENCE_SHA = "27697659efb6ff801cabe95aad83499fc41bdbf6";
export const REVIEW_THRESHOLD_PCT = 10;

export function referenceReport(rows) {
  if (!rows.length) throw Error("Missing U13a reference measurements");
  const findings = [];
  for (const {before, after, frameP95ChangePct, exportP95ChangePct} of rows) {
    if (before.profile !== after.profile || before.key !== after.key ||
        before.width !== after.width || before.height !== after.height ||
        before.seed !== after.seed || before.timeMs !== after.timeMs ||
        before.quality !== 0 || after.quality !== 0 ||
        !Number.isFinite(frameP95ChangePct) || !Number.isFinite(exportP95ChangePct)) {
      throw Error("Incomparable U13a reference measurement: " + before.key);
    }
    // Ignore floating-point error at exactly +10%, not genuine regressions.
    if (frameP95ChangePct > REVIEW_THRESHOLD_PCT + 1e-9 ||
        exportP95ChangePct > REVIEW_THRESHOLD_PCT + 1e-9) {
      findings.push({profile:before.profile,key:before.key,frameP95ChangePct,exportP95ChangePct});
    }
  }
  return {referenceSha:U13A_REFERENCE_SHA,fixtureAndProtocolSha:U13A_REFERENCE_SHA,
    comparison:"same-session, same backend and device",reviewThresholdPct:REVIEW_THRESHOLD_PCT,
    reviewRequired:findings.length>0,findings,rows};
}
