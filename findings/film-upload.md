# /film-upload/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Inspiration: `html-in-canvas-fun` photo filter experiments.

The question: can an ElementGL WebGL 2 fragment shader restrict a darkroom negative-to-print chemical wave effect strictly to an uploaded `<img>` box inside a live `<form>` while keeping `<input type="file">`, `<select>` and buttons untouched and interactive?

Yes. Passing the image box UV rectangle via `uFrameUv` confines the chemical wave shader strictly to the photo frame (`630x473` backing texture) while leaving the surrounding form chrome white and interactive.

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | Uploaded `630x473`, `gl.getError()=0` |
| Chemical frame isolation | Pass | `uProgress=0` photo `rgb(255,63,0)`, `uProgress=1` photo `rgb(34,147,212)`; outer white bar stayed `rgb(255,255,255)` |
| Preset switching | Pass | Corner pixel Neon `rgb(21,16,32)` to Botanical `rgb(255,240,211)` |
| Form hit testing | Pass | Hits: file label `true`, select `true`, button `true` |
| Split-wave mid-frame | Pass | `uProgress=0.5` top (undeveloped) `rgb(255,76,11)`, bottom (developed) `rgb(34,147,212)` |
| Live form hit alignment | Pass | Form `352x454` matches canvas `352x454`; file label, stock select and Re-develop hit at their drawn centres with `0px` vertical drift |
| Canvas smoke check | Pass | `film-canvas` `924x1192` (`1.10 MP`, `8.4 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=false` (`412/412`), `100.0%` drawn |

## Things that bit

- `ElementGL.begin()` resizes the canvas backing store to `CSS * dpr` (`630x473` at DPR `2.625`), so `gl.readPixels` checks must scale sample coordinates by `gl.drawingBufferWidth` and `gl.drawingBufferHeight`.
- Computing `uFrameUv` from untransformed `offsetLeft` and `offsetTop` isolates the chemical shader strictly to `#print-frame` without touching the outer form UI.
- In Blink, `position: absolute; inset: 0` on a direct child of `<canvas layoutsubtree>` does not stretch the child to the canvas height. At `1280x900` the form laid out at `422x363` inside a `518x454` canvas, so the stretched texture drew the file label, select and Re-develop button well below their hit boxes. `measureFrameUv()` now sizes the form from `canvas.clientWidth` and `canvas.clientHeight` through `--card-w` and `--card-h` (the viewport's `getBoundingClientRect()` includes its `1px` border, so I avoid it). The form measures `518x454` on desktop and `352x454` at `412x915`, with `0px` vertical drift on every probed control.
- `syncCardGeometry()` caches a `unit:width x height` key so `updateElementGeometry()` and the `data-hit-tick` toggle stop churning on every bath animation frame.

## Not verified

- Physical camera roll file picking and hardware GPU frame pacing on Chrome 159 for Android (verified here only in headless SwiftShader desktop emulation).
- Automated multi-second scroll jank budget (`npm run check:jank` requires Playwright, which is not installed in this environment).

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 7 checks passed (`924x1192` canvas, `8.4 MB`). Passing `uFrameUv` restricted the negative-to-print shader strictly to the `<img>` frame (`rgb(255,63,0)` to `rgb(34,147,212)`) while keeping the outer bar white (`rgb(255,255,255)`) and `<input type="file">`, `<select>` and buttons hitting exactly where they are drawn (`0px` vertical drift at `1280x900` and `412x915`).
