# U4 — A letter from the city

Base: 665efd12b4ef497ab89348af3db4b8d4a5ff3d21 (U3 merged in #14).

- Send: single dialog, recipient link default, editable-copy alternative,
  concise access disclosure, exact recipient preview in a new tab, clear
  QR purpose, secondary export section. No backend, account, analytics,
  external delivery or actual access-control change.
- Recipient: separate letter header, measured stage slot, progress and
  transport/creation CTA below the picture. No forced opening gate.
  Autoplay and reduced-motion startup preserved; render failure shows a
  friendly error. Only the recipient Player owns its event listeners.
- Poster: captured stage pixels shared by preview and poster download,
  held only while the dialog is open. Both output sizes preserve the
  full original aspect. Maximum-version QR quiet-zone/module space;
  public site host only, no payload in the footer. Existing frame
  image and recording exports remain independent.

## Acceptance

Source checks: all original DOM IDs retained; 128 total unique IDs,
all static Chinese body labels mapped to English. Added regression
coverage for contained layout, non-overlapping vertical text regions,
QR space, stable snapshot and cleanup, poster downloads, recipient
portrait geometry/reduced motion and exact payload. Keep all prior
checks, including modal focus, copy races, offline playback, CSP and
recording. CI publishes real screenshots and PNG poster downloads in
u4-letter-review. Inspect those actual visuals before merging.

No working full local checkout was available; full build, typecheck,
browser tests and actual visual QA are not claimed. Normal public-repo
CI is enabled. No merge/deployment.
