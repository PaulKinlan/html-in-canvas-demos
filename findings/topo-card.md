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
| Canvas smoke check | Pass | `topo-canvas` `924x1139` (`1.05 MP`, `8.0 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=false` (`412/412`), `100.0%` drawn |

## Things that bit

- Using central finite differences for gradient slope keeps major and minor isolines anti-aliased on SwiftShader without derivative artefacts.
- Compositing premultiplied DOM controls with `terrain * (1.0 - tex.a) + tex.rgb` preserves crisp white readouts, sliders and buttons over glowing ridges.

## Not verified

- Physical touch dragging and hardware GPU frame pacing on Chrome 159 for Android (verified here only in headless SwiftShader desktop emulation).
- Automated multi-second scroll jank budget (`npm run check:jank` requires Playwright, which is not installed in this environment).

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 6 checks passed (`924x1139` canvas, `8.0 MB`). Finite-difference isolines responded to cursor position (`L 133 -> 32`, `R 49 -> 139`), while `<output>` readouts stayed pure white (`rgb(255,255,255)`) and sliders and buttons stayed clickable.
