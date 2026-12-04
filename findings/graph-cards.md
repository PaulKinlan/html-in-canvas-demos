# /graph-cards/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Inspiration: CodeGrid's HTML-in-canvas 3D card graph demos (`codegrid-2026-hic`).

The question: can the CSS Custom Highlight API highlight live search matches directly inside 3D WebGL card textures uploaded via `HTMLSurfaces` without mutating DOM spans, while buttons and checkboxes on every card remain interactive in 3D space?

Yes. Registering a `Highlight` under `CSS.highlights.set()` and invalidating the surface causes Chrome to rasterise `::highlight(graph-match)` directly into the card texture (`240x150`, zero DOM span mutations), while `HTMLSurfaces` routes pointer hits and ring coordinates through the 3D projection.

| Check | Result | Measured detail |
| --- | --- | --- |
| Surface upload | Pass | `uploads=1`, texture `240x150`, centre `rgb(255,255,255)`, `gl.getError()=0` |
| Custom Highlight search | Pass | Yellow pixels before `=0` (`maxY=0`), after `CSS.highlights=1589` (`maxY=153`) |
| Highlight removal | Pass | Highlighted `yellowPx=1346`, after delete `=0` |
| 3D card interaction | Pass | `elementsFromPoint(168, 677)` hit button `true`, click fired `true` |
| Focus ring and reduced motion | Pass | Ring drift `0`, `CSS.highlights.has('fx-graph-match')=true`, `.motion-warn` toggled cleanly |
| Canvas smoke check | Pass | `graph-canvas` `756x900` (`0.68 MP`, `10.4 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=false` (`412/412`), `100.0%` drawn |

## Things that bit

- Calling `CSS.highlights.set(...)` followed by `surfaces.invalidate()` repaints yellow `::highlight(graph-match)` pixels straight into WebGL textures without mutating DOM spans, so the DOM structure inside each card stays untouched.
- Attaching a `'paint'` listener after `new HTMLSurfaces(...)` that calls `requestAnimationFrame(() => renderOnce())` makes sure updated card textures still redraw even when `prefers-reduced-motion` pauses the main loop.

## Not verified

- Physical touch drag and hardware GPU frame pacing on Chrome 159 for Android (verified here only in headless SwiftShader desktop emulation).
- Automated multi-second scroll jank budget (`npm run check:jank` requires Playwright, which is not installed in this environment).

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 6 checks passed (`756x900` canvas, `10.4 MB`, zero errors). `CSS.highlights` painted `1589` yellow pixels into the `240x150` WebGL card texture without DOM span edits and dropped to `0` on clear, while 3D card clicks and reduced motion toggling worked cleanly.
