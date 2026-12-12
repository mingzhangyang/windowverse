# U6 · Quick fixes (SkyLetter)

Base: `bac81ef` (U6–U10 plan on top of U5 `3e0370b`). Plan:
[U6-U10-PLAN.md](U6-U10-PLAN.md).

| Finding | Change |
| --- | --- |
| Recipient header printed the message before the city revealed it. | Title concealed (opacity, still in the accessible tree) until the first full pass ends; then it fades in and stays. Reduced motion / no autoplay: revealed at once. |
| "Make your own ✦" competed with playback. | Renamed 「回一封信 ✦」 / "Write one back ✦"; quiet during the show, primary after the reveal. |
| Debug text: "Lighting: s · hold" under the transport. | `#unitLine` visually hidden; transport is a single 44 px row (mobile stage space 80 → 64 px). |
| Always-on "10 chars · 10/500". | Shown only from 450 code units. |
| Shortcut paragraph at the top of Write. | Behind a 「键盘快捷键」 disclosure; hidden on touch-only devices and phone widths. |
| Reset beside Send, no confirmation, no undo. | Moved before the language toggle; 6 s 「已恢复默认 · 撤销」 toast restores state, config, URL and draft. |
| Full-width QR and secondary native share on phones; small Copy under the field. | Link field + Copy in one row; on touch devices native share leads full-width and the QR folds behind 「显示二维码」. |
| Ambiguous focus-mode icon. | Panel-close icon (frame, divider, chevron). |

Deviation from the plan: Reset stays in the header (reachable from every
pane, which existing tests and keyboard users rely on) but is separated from
Send and made undoable, instead of moving into a pane.

## Verification

Local run on this branch: typecheck, 226 unit tests, production build and
the full Playwright suite (106 passed, including the new
`tests/e2e/u6-quick-fixes.spec.ts`: concealed → revealed title, reduced
motion, hidden lighting status, char-count threshold, Reset undo with draft,
desktop vs touch send sheet). Screenshots inspected at 1440×900 and
iPhone 13 in zh-CN and en-US: editor, shortcuts, reset toast, send sheet,
recipient mid-show and after the first pass. No console errors.
