# /prose-objects/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Inspiration: CodeGrid's HTML-in-canvas 3D typography demos (`codegrid-3d-prose`).

The question: can lit 3D meshes intersect the depth plane of a live HTML article at CSS float and inline placeholder positions, stay aligned as font-size changes reflow the text, and preserve native text selection and button clicks when tilted?

Yes. Reading untransformed layout offsets inside the article aligns Three.js geometry to inline and floated slots across text reflows while native text selection and button hit-testing continue to work at 24 degrees of tilt.

| Check | Result | Measured detail |
| --- | --- | --- |
| Surface upload | Pass | `uploads=1`, solid `rgb(172,61,30)`, paper `rgb(251,248,241)`, `gl.getError()=0` |
| Reflow tracking | Pass | Slot `offsetTop` `67px -> 98px`, doc height `139px -> 208px`, mesh Y `-0.196 -> -0.108` |
| Native selection | Pass | `Selection.toString()="Selectable"` |
| Tilted button click | Pass | At `24 deg` tilt `elementsFromPoint(168, 677)` hit button `true`, `clicked=true` |
| Reduced motion | Pass | Spin held at `0.00 rad`, `tilt=-20 deg`, `slot=60x60px` |
| Canvas smoke check | Pass | `prose-canvas` `756x920` (`0.70 MP`, `10.6 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=false` (`412/412`), `100.0%` drawn |

## Things that bit

- Walking `offsetLeft` and `offsetTop` up to `#prose-doc` via `layoutBoxIn()` avoids `getBoundingClientRect()` 3D transform distortion after `updateElementGeometry()`.
- Rebuilding `PlaneGeometry(PLANE_W, ph)` on height changes also requires clearing `surface.frame = undefined` and `surface.last = null` so `HTMLSurfaces` recomputes its projective hit-test frame.
- Setting `mesh.userData.noOcclude = true` on decorative polyhedra prevents accidental occlusion of adjacent text and buttons.

## Not verified

- Physical touch drag and hardware GPU frame pacing on Chrome 159 for Android (verified here only in headless SwiftShader desktop emulation).
- Automated multi-second scroll jank budget (`npm run check:jank` requires Playwright, which is not installed in this environment).

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 6 checks passed (`756x920` canvas, `10.6 MB`). Font reflow shifted slot `offsetTop` `67px -> 98px` with mesh Y tracking `-0.196 -> -0.108`, `Selection` read `"Selectable"`, and clicks succeeded at `24 deg` tilt.
