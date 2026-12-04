# /gooey-type/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Inspiration: `html-in-canvas-fun` and CodeGrid metaball typography work.

The question: can one ElementGL WebGL 2 pass evaluate a radial Gaussian kernel on live DOM glyphs and fuse pointer ink droplets into editable serif typography at a sharp alpha threshold while keeping buttons clickable?

Yes. Keeping the card background transparent lets premultiplied `uTex.a` act directly as a glyph alpha mask in a single 25-tap WebGL 2 pass, fusing ink drops into editable serif letters at `7.7 MB` while DOM controls stay clickable.

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | Uploaded `630x420`, `gl.getError()=0` |
| Metaball bridge fusion | Pass | Gap pixel luminance apart `248`, fused bridge `26` |
| Live DOM editing | Pass | Dark glyph samples in `x=86..146px`: before `=0`, after edit `=46` |
| DOM hit testing | Pass | Heading hit `true`, button hit `true` |
| Reduced motion draw | Pass | Static reduced-motion draw `gl.getError()=0`, `.motion-warn` toggled cleanly |
| Live card hit alignment | Pass | Card `352x414` matches canvas `352x414`; heading, Obsidian chip and Reset word hit at their drawn centres with `0px` vertical drift |
| Canvas smoke check | Pass | `gooey-canvas` `924x1087` (`1.00 MP`, `7.7 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=false` (`412/412`), `100.0%` drawn |

## Things that bit

- Setting `background: transparent` on the drawable card turns premultiplied `uTex.a` into an exact glyph mask for the single-pass 25-tap Gaussian metaball shader without needing an extra FBO.
- Combining trailing drops with smooth-max (`smax`) rather than raw summation prevents stacked stationary drops from inflating the resting blob radius.
- In Blink, `position: absolute; inset: 0` on a direct child of `<canvas layoutsubtree>` does not stretch the child to the canvas height. At `1280x900` the card laid out at `464x290` inside a `558x414` canvas, so the stretched texture drew the ink chips and Reset word well below their hit boxes. I now size the card from `canvas.clientWidth` and `canvas.clientHeight` through `--card-w` and `--card-h` (the viewport's `getBoundingClientRect()` includes its `1px` border, so I avoid it). The card measures `558x360` on desktop and `352x414` at `412x915`, with `0px` vertical drift on every probed control.
- Once the card filled the whole canvas, desktop showed a `130px` empty band above the ink chips, because the paragraph fits on three lines there. A `min-width: 600px` media query trims the viewport to `362px` tall, which leaves room for the droplet trail without the dead space.
- `syncCardGeometry()` caches a `unit:width x height` key so `updateElementGeometry()` and the `data-hit-tick` toggle stop churning on every spring-physics frame.

## Not verified

- Physical touch dragging and hardware GPU fill-rate on Chrome 159 for Android (verified here only in headless SwiftShader desktop emulation).
- Automated multi-second scroll jank budget (`npm run check:jank` requires Playwright, which is not installed in this environment).

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 7 checks passed (`924x1087` canvas, `7.7 MB`). Single-pass Gaussian metaballs fused ink bridges (gap luminance `248 -> 26`), live typing added `46` glyph samples, and sizing the card from the canvas box keeps the heading and buttons hitting exactly where they are drawn (`0px` vertical drift at `1280x900` and `412x915`).
