# Pour to share between two trays (`/pour-share/`)

Measured in headless Chrome Canary `161.0.8207.0` (2026-12-08) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`) on SwiftShader WebGL. Credit: Pour to Share by Samritha Sudhagar ([Memorables](https://memorabl.es/work/pour-to-share), [original post](https://x.com/Samritha22/status/2128868007380492615)), logged in `docs/ui-watch/2026-12-08.md`.

The question: can one `ElementGL` WebGL 2 shader pour a live `<figure>` photo card across the gap between two `<section>` trays as a curved liquid stream, then move the DOM node into the target tray and keep its favourite `<button>` clickable within 1 px?

Yes. Both `<section>` trays (`My Roll` and `Shared Box`) sit inside one drawable `<div id="ps-board" drawable>` child of a single `ElementGL` WebGL 2 canvas, separated by a transparent gap. At rest the shader composites `uTex` 1:1 and `updateElementGeometry()` aligns every card's favourite `<button>`. When tilt crosses ±18 degrees (from the range slider or `DeviceOrientation`), or when you press Pour next, the fragment shader drains the top card's source box, traces a quadratic Bezier arc across the gap, stretches the card's UVs along the refracted meniscus ribbon with a Fresnel rim highlight, and pools the pixels into the destination slot. Once `uPour` reaches 1, the actual `<figure>` DOM node moves into the target tray, both `<output>` counts update, `requestPaint()` triggers a fresh `texElementSubImage2D()` upload, and `updateElementGeometry()` plus a data-attribute toggle refreshes hit testing in the new tray.

| Check | `412x915` (DPR `2.625`) | `1280x900` (DPR `1`) |
| --- | --- | --- |
| Texture upload & shader compile | Pass (`788x394`, `gl.getError()=0`) | Pass (`300x150`, `gl.getError()=0`) |
| DPR-scaled buffer (< 4 MP) | Pass (`926x1181` for `352.7x450.0` CSS px, `1.09 MP`, `8.3 MB`, texture `927x1181`) | Pass (`580x450`, `0.26 MP`, `2.0 MB`, texture `580x450`) |
| Mid-pour stream across gap | Pass (`0` px at rest; `12782` stream px at `uPour=0.5`: `9758` warm card pigments, `1111` rim/highlight px) | Pass (`0` px at rest; `1882` stream px at `uPour=0.5`: `1424` warm card pigments, `170` rim/highlight px) |
| DOM transfer & counts | Pass (`amber-coast` moved to Shared Box, Roll `3->2`, Box `2->3`, uploads `3->4`) | Pass (`amber-coast` moved to Shared Box, Roll `3->2`, Box `2->3`, uploads `3->4`) |
| Hit testing (resting & transferred) | Pass (resting `0.09, -0.19 px`; transferred in Shared Box `0.77, -0.19 px`, `aria-pressed` `false->true`) | Pass (resting `0.00, 0.00 px`; transferred in Shared Box `0.00, 0.00 px`, `aria-pressed` `false->true`) |
| Reverse tilt pour (`-24°`) | Pass (`botanical` moved back to My Roll, Roll `3->4`, Box `2->1`) | Pass (`botanical` moved back to My Roll, Roll `3->4`, Box `2->1`) |
| Reduced-motion determinism | Pass (`0` of `1005376` bytes differ at `uClock=0`; `.motion-warn` shown) | Pass (`0` of `145600` bytes differ at `uClock=0`; `.motion-warn` shown) |
| Canvas smoke check | Pass (`100.0%` drawn, `lost=0`, `openSnapshots=0`, `wrongDraw=0`, overflow `0` at `412/412`) | Pass (`100.0%` drawn, `lost=0`, `openSnapshots=0`, `wrongDraw=0`, overflow `0` at `1280/1280`) |

Animated `"Pour next"` check: completed in `973 ms` on `412x915` (`974 ms` on `1280x900`), transferring `amber-coast` from My Roll into Shared Box and hitting its favourite button in Shared Box (`0.77, -0.19 px` on phone, `0.00, 0.00 px` on desktop) to toggle `aria-pressed` to `true`.

## Things that bit

- Walking `offsetLeft` and `offsetTop` to measure a `<button>` inside a bordered `position: relative` `<figure>` missed `offsetParent.clientLeft` and `clientTop` (1 px each), making my first hit-test probe report `1.35 px` horizontal error on the transferred button. Including `clientLeft`/`clientTop` brought the error to `0.77 px` at DPR `2.625` and `0.00 px` at DPR `1`.
- At fractional DPR `2.625`, a `border-box` 1 px border on `.ps-viewport` left the canvas `450.48` CSS px tall (`1183` device px) while `canvas.clientHeight` rounded to `450` (`1181` device px), causing a 2 px mismatch against the integer `clientHeight * dpr` check. Switching `.ps-viewport` to `box-sizing: content-box` with `height: 450px` and comparing against `getBoundingClientRect()` fixed the rounding drift.
- Mapping `uCard` as `1.0 - localT` for left-to-right pours mirrored the card's caption backwards inside the liquid stream; flipping it to `localT` kept the text upright as it poured.
- Mid-pour hit testing isn't possible with a single `updateElementGeometry()` affine matrix while the card stretches along a curved Bezier stream. Hit testing resumes as soon as the `<figure>` node moves into the destination tray and `updateElementGeometry()` plus a data-attribute toggle runs after the next `paint`.

## Not verified

- Real `DeviceOrientation` gyroscope tilt (`gamma`) and iOS `DeviceOrientationEvent.requestPermission()` flow on physical phone hardware. Headless Chrome Canary has no accelerometer, so only the Tilt range slider and `"Pour next"` button were exercised live.
- Hardware GPU frame pacing during the 780 ms liquid pour animation on an Android phone (only SwiftShader software WebGL was measured here).
- The 2D `drawElementImage()` fallback route (only triggers where WebGL 2 `texElementSubImage2D()` is absent) and screen-reader announcements when a `<figure>` moves between `<section>` trays.

## For the index

Chrome Canary `161.0.8207.0` (2026-12-08), motion and WebGL: one `ElementGL` fragment shader pours a live `<figure>` photo card across the empty gap between two `<section>` trays (`12782` stream pixels at `uPour=0.5`, `0` at rest), then moves the DOM node into the target tray and refreshes `updateElementGeometry()`. All 8 checks pass on `412x915` DPR `2.625` (`926x1181`, `1.09 MP`, `8.3 MB`) and `1280x900` (`580x450`, `0.26 MP`, `2.0 MB`), with the transferred card's favourite `<button>` hitting within `0.77 px` on phone and `0.00 px` on desktop.
