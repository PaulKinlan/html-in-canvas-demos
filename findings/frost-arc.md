# /frost-arc/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Credit: Opera's HTML-in-canvas demos at [next.opera.com/html-in-canvas](https://next.opera.com/html-in-canvas), which have checkboxes that frost when ticked and controls with electric arcs (found in `docs/ui-watch/2026-11-30.md`).

The question: can one ElementGL WebGL 2 fragment shader grow frost around ticked `<input type="checkbox">` chips and crackle arcs along `<input type="range">` tracks, placed from `offsetLeft` and `offsetTop`, while the native form keeps working by touch, mouse and keyboard?

Yes. The page walks `offsetLeft` and `offsetTop` up to the card each frame and passes three chip rectangles and two track rectangles as uniforms. Frost is a rounded-rectangle distance field with Voronoi facets and needle dendrites, drawn behind the premultiplied form texture. Arcs are a jittered strand, a second fainter strand and three branches from the track start to the thumb, added over the texture so they cross the native track. The form keeps its hit boxes through `updateElementGeometry()`.

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | Fixture card uploaded `630x368`, `gl.getError()=0` |
| DPR-scaled buffer | Pass | `gl.drawingBufferWidth x gl.drawingBufferHeight` = `924x1223` for `352x466` CSS px at DPR `2.625` (`1.13 MP`); card texture `924x1223` |
| Frost halo growth | Pass | Ring 6 px outside a `120x40` rectangle: luma `18 -> 119`; 4 px inside: luma `19 -> 137` (frost amount 0 then 1) |
| Arc follows slider value | Pass | Columns with a pixel over luma 200 near the track: charge 0 = `0`; charge 0.4 = `33` before the thumb and `0` past it; charge 0.9 = `83` |
| Live form state | Pass | Clicking Shield and setting Field flux to 80 gave chip rectangle `127,146 99x44` from `offsetLeft`/`offsetTop`, flux charge `0.8`, `<output>` `"80%"` |
| Hit testing | Pass | Card `466px` vs canvas `466px` (offset diff `0`, rect diff `0.00`); Thaw all (the bottom control) hit at its top, centre and bottom with `0.00px` vertical offset; Field flux slider and Vents checkbox hit; slider takes focus |
| No vertical streaks | Pass | 41 frames at `uClock` 0 to 10 s in 0.25 s steps; tallest bright column run `13.0 px` against a `32 px` limit. Before the fix, headless Canary without the SwiftShader flags (DPR 1) measured `138.0 px` at the Field flux thumb |
| Reduced-motion determinism | Pass | `0` of `910928` bytes differ between two frames at `uClock=0`; `4617` bright frost or arc pixels; `.motion-warn` shown and cleared |
| Canvas smoke check | Pass | `fa-canvas` `924x1223` (`1.13 MP`, `8.6 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, no horizontal overflow (`412/412`), `100.0%` drawn |

## Things that bit

- Chrome sent no `change` event to my `MediaQueryList` for `prefers-reduced-motion`. The frame loop read `reducedQuery.matches` every frame, and once that read had picked up the new value the event never came: in a probe my listener counted `0` while a fresh `matchMedia()` listener on the same page counted `1`. I now read `.matches` once and follow `event.matches` after that. This is general Blink behaviour, not specific to HTML-in-canvas.
- `/shared/learn.js` only shows the reduced-motion notice for a page listed in `/shared/pages.js`, which `npm run build` writes. Until then the page puts up its own `.motion-warn` paragraph, and only when learn.js has not already put one up.
- `<output>` is a labelable element. Inside a `<label>` that also wraps a range input, the label's control was the `<output>`, so tapping the label text did nothing useful. `for="rng-charge"` on the label fixes it.
- The card is a direct child of `<canvas layoutsubtree>`. I sized it with `left: 0; top: 0` and `--card-w`/`--card-h` copied from `canvas.clientWidth`/`clientHeight` instead of `inset: 0`, and the hit check measured `0px` between card and canvas heights.
- `pow(sin(PI * a), 0.6)` in the arc envelope gave NaN at the thumb, where `a` clamps to 1 and float32 `sin(3.1415927)` is a tiny negative number. On SwiftShader it never showed; on the GPU used by `capture-canary.mjs` it drew two white vertical lines 140 px tall in `social.jpg`. `max(sin(PI * a), 0.0)` fixes it, and a check now scans 41 clock values for tall bright runs (`138.0 px` before the fix, `13.0 px` after, without the SwiftShader flags).
- At full reach the frost covered the "Coolant loops" legend. I shortened the reach from 54 px to 46 px and gave the legend a dark backing.

## Not verified

- Physical touch dragging, keyboard arrow keys on the sliders and hardware GPU frame pacing on Chrome 159 for Android. Only headless SwiftShader at `412x915` DPR `2.625` was run, where a probe counted about 25 to 35 animation frames a second at `924x1223`.
- The automated scroll jank budget (`npm run check:jank` needs Playwright, which is not installed here).
- The 2D `drawElementImage()` fallback path, which only runs where WebGL 2 `texElementSubImage2D()` is missing.

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 9 checks pass on a `924x1223` canvas (`1.13 MP`, `8.6 MB`). Frost around a ticked rectangle raised nearby luma from `18` to `119`, the arc stopped at the thumb (`33` bright columns before it, `0` after), the bottom control hit at its drawn position with `0.00px` offset, and no arc drew a bright vertical run over `13.0 px` across 41 clock values. A `pow()` of a slightly negative `sin()` drew NaN streaks on a hardware GPU but not on SwiftShader. Reading `MediaQueryList.matches` every frame stopped its `change` event from arriving in Chrome, so pages that poll it should cache the value.
