# /topo-card/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Inspiration: `underglass.dev` procedural glass and topographic surface studies.

The question: can an ElementGL WebGL 2 shader draw anti-aliased topographic isolines that raise glowing ridges beneath the cursor and pinned peaks behind a transparent drawable card while live `<output>` figures, `<input type="range">` and radio controls stay crisp and clickable?

Yes. Using central finite differences for gradient slope avoids derivative artefacts on SwiftShader while premultiplied alpha compositing (`terrain * (1.0 - tex.a) + tex.rgb`) keeps white `<output>` text, range sliders and buttons legible over glowing terrain ridges.

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | Uploaded `630x420`, `gl.getError()=0` |
| Cursor ridge response | Pass | Cursor left: `L=133, R=49`; cursor right: `L=32, R=139` |
| Crisp HUD compositing | Pass | Foreground bar pixel stayed white `rgb(255,255,255)` after `<output>` update |
| Control hit testing | Pass | Hits: `<input type="range">=true`, `<button>=true` |
| Reduced motion determinism | Pass | Two static frames matched pixel `rgb(13,32,24)`, `.motion-warn` toggled cleanly |
| Live card hit alignment | Pass | Card `352x434` matches canvas `352x434`; Ridge gain, Pin peak and Reset peaks hit at their drawn centres with `dy` of `-0.1px`, `0px` and `0px` |
| Canvas smoke check | Pass | `topo-canvas` `924x1139` (`1.05 MP`, `8.0 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=false` (`412/412`), `100.0%` drawn |

## Things that bit

- Using central finite differences for gradient slope keeps major and minor isolines anti-aliased on SwiftShader without derivative artefacts.
- Compositing premultiplied DOM controls with `terrain * (1.0 - tex.a) + tex.rgb` preserves crisp white readouts, sliders and buttons over glowing ridges.
- Paul reported that mouse hits landed too far up the card. In Blink, `position: absolute; inset: 0` on a direct child of `<canvas layoutsubtree>` does not stretch the child to the canvas height. At `1280x900` the card laid out at `518x342` inside a `518x434` canvas, `92px` short. `ElementGL.rect()` stretched that shorter texture across the full canvas while `updateElementGeometry()` scaled the hit boxes uniformly by width, so Pin peak and Reset peaks were hit-tested well above where they were drawn.
- The fix pins the card to the measured canvas box: `left: 0; top: 0; width: var(--card-w); height: var(--card-h)`, with `measureCard()` writing `canvas.clientWidth` and `canvas.clientHeight` into those properties. I measure the canvas and not the viewport, because `getBoundingClientRect()` on the viewport includes its `1px` border and made the card `2px` too wide. After the fix the card is `518x434` on desktop and `352x434` at `412x915`, and every probed control has `0px` to `0.5px` of vertical drift.
- `syncCardGeometry()` now caches a `unit:width x height` key, so `updateElementGeometry()` and the `data-hit-tick` toggle only run when the scale or backing store changes, not on every animation frame.

## Not verified

- Physical touch dragging and hardware GPU frame pacing on Chrome 159 for Android (verified here only in headless SwiftShader desktop emulation).
- Automated multi-second scroll jank budget (`npm run check:jank` requires Playwright, which is not installed in this environment).

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 7 checks passed (`924x1139` canvas, `8.0 MB`). Finite-difference isolines responded to cursor position (`L 133 -> 32`, `R 49 -> 139`), while `<output>` readouts stayed pure white (`rgb(255,255,255)`) and the card now fills the canvas so sliders and buttons hit exactly where they are drawn (`0px` vertical drift at `1280x900` and `412x915`).
