# Pinch-density photo grid under a glass lens (`/pinch-grid/`)

Measured in headless Chrome Canary `161.0.8200.0` on 2026-12-04 at `412x915` (DPR `2.625`, SwiftShader WebGL). Idea from [Atlas's pinch-density grid](https://x.com/atlasformac/status/2125636285226459272) ([via memorabl.es](https://memorabl.es/work/atlas-for-ios-sneak-peek)), listed in `docs/ui-watch/2026-12-04.md`.

The question: can one `ElementGL` fragment shader bend a grid of live `<article>` and `<button>` photo tiles through a spherical lens and blur the neighbours by pinch density, while the tiles, the density `<input type="range">` and the lens toggle stay clickable, and taps inside the lens reach the tile drawn there?

Yes, with one piece of JavaScript the API does not provide. The lens and the blur are one fragment shader over one uploaded texture of the whole card, and nothing outside the grid box is distorted, so the controls hit where they are drawn. Inside the lens the picture and the hit boxes disagree, because `updateElementGeometry()` only takes an affine matrix. I ran the shader's lens mapping in JavaScript on each click inside the lens and clicked whatever `elementsFromPoint()` found at the mapped point.

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | 12-tile grid card `300x260` CSS px uploaded as a `789x683` texture, `gl.getError()=0` |
| DPR-scaled buffer | Pass | Fixture `578x368` (expected `578x368`); visible canvas `935x1360` for `356x518` CSS px |
| Lens magnification | Pass | 10 px red square reaches `5.0 px` from the centre with the lens off, `12.2 px` with it on at magnification 2.5 (x2.46) |
| Neighbour blur by density | Pass | Soft edge pixels across 80 px of 12 px stripes: lens off `0`, density 3 (blur 2.0 px) `54`, density 7 (blur 8.0 px) `91` |
| Density state change | Pass | Tile width `89 px` at 3 columns, `42 px` at 6 (x2.12), `data-dense` set, sampled texture pixel changed `175,220,244` to `202,65,122`; lens radius 64 to 86 px, magnification 1.7 to 2.8 |
| Tap routed through the lens | Pass | Layout box at the tap point is tile B; the pixel there is tile A's `rgb(225,29,72)`; the lens maps the tap to x=117.3 inside A; clicks received: A only |
| Visible card hit alignment | Pass | Card `518 px` and canvas `518 px` tall (diff 0), bounding boxes differ by `0.00 px`; `elementsFromPoint()` found the Lens `<button>` at its drawn centre, offset `-0.11, 0.00 px` |
| Reduced motion determinism | Pass | Lens step snaps to the target at 16 ms and 500 ms, asks for no further frame, 5 sampled pixels identical; `.motion-warn` shown and cleared when the preference was toggled |
| Canvas smoke check | Pass | `pg-canvas` `935x1360` (`1.27 MP`, `9.7 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, no overflow (`412/412`), `100.0%` drawn |

## Things that bit

- Writing the same text into an `<output>` inside the drawable card still fires another `paint` event. My first version wrote the readouts on every draw, so each paint uploaded, drew, wrote and asked for the next paint: `requestAnimationFrame` ran 4 times in about 550 ms in the harness and the `prefers-reduced-motion` change event arrived too late for the check. Writing only text that changed left 2 paints at rest and 36 animation frames in the same window.
- `aspect-ratio: 1` on the tiles did not give square tiles in a fixed-height grid inside the canvas: they drew as short rectangles about 78 by 43 px. Setting `grid-auto-rows` from the measured column width fixed it. I did not check whether the same grid outside a canvas does the same.
- The card follows the `inset: 0` rule from `/colony-card/`: explicit `left`, `top`, `width: var(--card-w)` and `height: var(--card-h)`, copied from the canvas box in script, so the drawn quad and the hit boxes have the same height.
- `/shared/learn.js` only shows its reduced-motion notice for pages already in the generated menu, so the page has its own notice that stands in until `npm run build` adds it, and hides itself when the shared one appears.
- A mouse tap is always at the lens centre, because the lens follows the pointer, so routing only changes anything on touch, where the lens stays put until a tile is tapped. The routing uses the lens position at `pointerdown`.

## Not verified

- A real two-finger pinch and touch taps on Chrome 159 for Android. The pinch handler (two touch pointers on a grid with `touch-action: pan-y`) and the trackpad pinch (`wheel` with `ctrlKey`) were not driven by the checks; a test on the phone would verify them.
- Frame pacing of the 18-tap blur on a phone GPU while the lens glides. `npm run check:jank` needs Playwright, which is not installed here.
- The 2D fallback (lens drawn as a second, scaled `drawElementImage()` inside a clip, no blur) was not run, because WebGL 2 was available.

## For the index

- WebGL / ElementGL, C161 measured: one fragment shader puts a spherical lens and density-driven radial blur over a live grid of `<article>` tiles and `<button>`s; magnification measured at x2.46 and blur soft pixels 0, 54, 91 for lens off, 3 and 7 columns.
- Hit testing, C161 measured: `updateElementGeometry()` cannot describe a lens, so taps inside it land on the laid-out tile, not the drawn one; running the shader's mapping in JavaScript and clicking the element `elementsFromPoint()` finds at the mapped point delivered the click to the drawn tile.
- Paint event, C161 measured: setting `textContent` to the same text on an element inside a drawable canvas fires another `paint` event, which turns a draw-then-update-readouts handler into an endless paint loop.
