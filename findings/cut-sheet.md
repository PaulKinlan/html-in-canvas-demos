# Cut a cloth sheet to reveal the page (`/cut-sheet/`)

Measured in headless Chrome Canary `161.0.8207.0` (2026-12-08) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`) on SwiftShader WebGL. Credit: [Resend Studio](https://x.com/zehf/status/2128548848523943986) by Zeh Fernandes ([via Memorables](https://memorabl.es/work/resend-studio)), noted in `docs/ui-watch/2026-12-07.md`.

The question: can one `ElementGL` WebGL 2 canvas draw both a live `<main>` reveal layer and a severable Verlet cloth `<article>` cover with fold-normal lighting, then toggle `inert` and call `updateElementGeometry()` so every revealed button and link hits where it's drawn?

Yes. Both `<main drawable>` and `<article drawable>` sit inside one `<canvas content="drawable" layoutsubtree>` with explicit `--card-w` and `--card-h` dimensions synced from the canvas box. `ElementGL.upload()` uploads whichever child changed into its own WebGL texture on the single context. Each frame draws `<main>` as a flat quad, then runs a custom cloth shader program on the same `ElementGL` context to cast a drop shadow and draw a 22 by 26 Verlet spring grid (621 vertices, 1,144 triangles) with per-vertex fold normals and guarded specular sheen. Dragging across the cover severs links along the blade line, runs a breadth-first check from the pinned top row to drop detached pieces under gravity, and pops remaining edge pins once a slash spans the sheet. Once cleared (or once all controls sit uncovered), the cover turns `inert`, `<main>` enables pointer events, and `updateElementGeometry()` plus a toggled attribute align all four revealed controls with their drawn boxes.

| Check | Result | Measured detail (`412x915` DPR `2.625`) | Measured detail (`1280x900` DPR `1`) |
| --- | --- | --- | --- |
| Two-layer `ElementGL` upload | Pass | `under` `578x420`, `sheet` `578x420`, `gl.getError()=0` | `under` `220x160`, `sheet` `220x160`, `gl.getError()=0` |
| DPR-scaled buffer (< 4 MP) | Pass | `927x1183` for `353.1x450.5` CSS px (`1.10 MP`, `18 MB`, peak `19 MB`); `under` and `sheet` `927x1182` | `518x450` for `518.0x450.0` CSS px (`0.23 MP`, `3.7 MB`, peak `4.0 MB`); `under` and `sheet` `518x450` |
| Diagonal cut and gravity clear | Pass | Fixture: `104` links severed, cleared in `42` steps (`0%`), centre `rgb(255,255,250) -> rgb(18,196,104)`. Live page: `Cut diagonal` severed `164` links and cleared in `1375 ms`; freehand drag severed `144` links and cleared | Fixture: `104` links severed, cleared in `42` steps (`0%`), centre `rgb(255,255,250) -> rgb(18,196,104)`. Live page: `Cut diagonal` severed `145` links and cleared in `1322 ms`; freehand drag severed `127` links and cleared |
| Fold-normal shading | Pass | `190673` pixels changed luminance under sinusoidal Z fold; luminance span `237.2` (`11..248`) | `27736` pixels changed luminance under sinusoidal Z fold; luminance span `237.2` (`11..248`) |
| Revealed `<main>` hit testing | Pass | `under` `450px` vs canvas `450px` (rect diff `0.48`); `inert ok=true`; 4/4 targets hit (`Approve build` `dx=-0.01, dy=-0.16`, `Run smoke test` `dx=-0.57, dy=-0.16`, `Jump to findings` `dx=-0.01, dy=-0.22`, `Compare with /cloth/` `dx=-0.57, dy=-0.22`; max `0.57 px`); real click incremented `<output>` to `1 action` | `under` `450px` vs canvas `450px` (rect diff `0.00`); `inert ok=true`; 4/4 targets hit (all `dx=0.00, dy=0.19`; max `0.19 px`); real click incremented `<output>` to `1 action` |
| Reduced motion | Pass | `0` of `595980` bytes differed across two renders; instant clear left `coveredFraction=0`; `.motion-warn` shown under `prefers-reduced-motion: reduce` | `0` of `86400` bytes differed across two renders; instant clear left `coveredFraction=0`; `.motion-warn` shown under `prefers-reduced-motion: reduce` |
| Canvas smoke check and guards | Pass | `cut-sheet cloth stage 100.0%`; `0` JS errors, `0` lost contexts, `0` open snapshots, `0` wrong draw sizes, peak `2` WebGL contexts (`1` alive after fixtures), `0` unasked readbacks, no horizontal overflow (`412/412`) | `cut-sheet cloth stage 100.0%`; `0` JS errors, `0` lost contexts, `0` open snapshots, `0` wrong draw sizes, peak `2` WebGL contexts (`1` alive after fixtures), `0` unasked readbacks, no horizontal overflow (`1280/1280`) |

## Things that bit

- At DPR `2.625`, the 1 px border on `.cs-viewport` rounded to subpixel CSS size (`353.1x450.5`). `ElementGL` sizes the backing store from `ResizeObserver` `contentBoxSize` (`927x1183`), whereas `Math.round(canvas.clientHeight * 2.625)` gave `1181` (2 px off). Checking against `canvas.getBoundingClientRect()` fixed the false failure on fractional DPR screens.
- In WebGL clip space with Y flipped downward, a top-left -> top-right -> bottom-left triangle winds clockwise, so `gl_FrontFacing` was false on the front face until I emitted `(a, c, b)` and `(b, c, d)` while keeping `(b - a) x (c - a)` for the `+Z` face normal.
- `/shared/style.css` sets `main { max-width: 960px; margin: 0 auto; padding: 28px 16px 80px; }`, which also matched the `<main drawable>` child inside `<canvas>`. Resetting `max-width: none; margin: 0;` on `.cs-layer` kept the reveal layer flush with the canvas.
- On the 412 px viewport (`353 px` canvas width), the original cover header text wrapped `DRAG TO CUT` onto two lines. Shortening the label and setting `white-space: nowrap` kept the top strip on one line.

## Not verified

- Real finger touch dragging, scroll handoff (`touch-action: none` while intact to `touch-action: pan-y` after clearing), and hardware GPU frame pacing on Chrome 159 for Android. Only headless Chrome Canary `161.0.8207.0` with SwiftShader was run here.
- Screen reader announcements (TalkBack / VoiceOver) when `inert` flips from `<main>` to `<article>` as the cover clears.
- The automated scroll jank harness (`npm run check:jank` requires Playwright, which isn't installed in this environment).

## For the index

Chrome Canary `161.0.8207.0` (2026-12-08), motion and WebGL: one `ElementGL` WebGL 2 canvas uploads two drawable children (`<main>` underneath, `<article>` cover sheet on a 22 by 26 Verlet cloth mesh with fold-normal shading and cast shadow). Dragging severs spring links so the sheet parts under gravity (`Cut diagonal` severed `164` links and cleared in `1375 ms` at `412x915` DPR `2.625`, `1.10 MP`, `18 MB`), flipping `inert` and calling `updateElementGeometry()` so all four revealed controls hit at their drawn centres with `0.57 px` max offset (`0.19 px` on desktop). All 7 live checks pass.
