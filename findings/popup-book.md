# /popup-book/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Inspiration: Thomas Nattestad's [Momotarō Pop-Up Book](https://html-in-canvas-fun.netlify.app/Momotaro%20Pop-Up%20Book/index.html) in [html-in-canvas-fun](https://github.com/ThomasTheDane/html-in-canvas-fun), logged in `docs/ui-watch/2026-12-04.md`.

The question: can live HTML cutouts with buttons and a `<details>` element stand up on hinged 3D planes as a pop-up book opens, with every control still hit exactly where it is drawn at every fold angle?

Yes. One `<input type="range">` (0 to 180 degrees) turns the story page about the spine, and each of three cutouts takes its own raise angle from it: its top edge is held on the ray at 94% of the open angle, so the raise angle is where that ray crosses the circle the top edge swings on. The companions stand at 24 degrees, Momotarō at 46 and the island at 70, so the book rests open at 72 degrees with all three upright. `HTMLSurfaces` sends each plane's projective matrix to `updateElementGeometry()` every frame, and scanning `elementFromPoint()` along the drawn centre line of each control (on the turning story page and on the cutouts) finds its hit edges within 0.8 px of its drawn edges at 72 and at 40 degrees.

| Check | Result | Measured detail |
| --- | --- | --- |
| Surface upload | Pass | 5 surfaces, each kept its CSS size in the canvas: wall and floor `416x304` to `832x608`, island `352x152` to `704x304`, Momotarō `176x128` to `352x256`, friends `192x80` to `384x160`; `gl.getError()=0` |
| DPR-scaled drawing buffer | Pass | `drawingBuffer 756x820` = CSS `378x410` × `2` (pixel ratio capped at 2, `devicePixelRatio 2.625`); peach print pixel `rgba(244,193,169,255)` read where the Momotarō cutout is drawn |
| Open angle drives every hinge | Pass | Raise angles island/Momotarō/friends at 0°: `0/0/0`, 30°: `40.3/58.3/90`, 72°: `90/90/90`; output `72°`; sweep 0 to 180° monotonic, smallest gap under the page `0.06°` (at 1°); Share button not hit at its would-be place when closed |
| Buttons on raised cutouts | Pass | Share at 40° (cutout raised `78.0°`): `14.3px` tall, hit edges top `-0.4px` bottom `0.1px`, rect centre dy `-0.1px`; Share at 72°: `16.7px`, top `-0.4px` bottom `-0.4px`, dy `-0.1px`; monkey (bottom-most control) at 72°: `39.5px`, top `-0.7px` bottom `-0.4px`, dy `-0.3px`; click on the element at the drawn point: dango `3→2`, dog joined, Momotarō texture uploads `+1` |
| Story page button and island `<details>` | Pass | Next line at 40°: `5.1px` tall, top `-0.7px` bottom `0.0px`, dy `0.0px`; at 72°: `14.2px`, top `-0.4px` bottom `0.1px`, dy `-0.1px`. Summary at 40° (island raised `53.2°`): `5.9px`, top `-0.5px` bottom `-0.1px`; at 72°: `11.9px`, top `-0.8px` bottom `-0.3px`, dy `0.0px`. Clicks at the drawn centres: story line changed, `details.open=true`, uploads story page `+1`, island `+1` |
| Reduced motion | Pass | Matrix drift over 450 ms `0`, no queued frame, open `72°`, raise angles `90/90/90`; `.motion-warn` shown under emulated `prefers-reduced-motion: reduce` and removed after |
| Canvas smoke check | Pass | `book-canvas` `756x820` (`0.62 MP`, `9.5 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=false` (`412/412`), `58.0%` of pixels drawn, zero JS errors |

## Things that bit

- Hit boxes trail the picture while the book moves. The first version eased the open angle by a fixed fraction per frame, and on SwiftShader the opening fold was still at 69 degrees 4.7 seconds after load. An overlay of each control's `getBoundingClientRect()` on a screenshot then showed Next line 10 to 12 px below its drawing, because the rects and the picture came from different frames. The fold is now a 1.1 s tween timed by the clock, the loop stops when the book settles (the idle camera sway is gone), and the same overlay lines up at desktop `1280x900` and at `412x915`.
- `offsetTop` is rounded to whole pixels and measured from the offsetParent's padding edge, not its border edge. My first projection of the `<summary>` inside the bordered sign ignored the 2 px border and was 1.4 px off. The check now lays out an untransformed copy of the surface for a moment and reads fractional positions from the copy's `getBoundingClientRect()`.
- With `line-height: 1.2` the summary's text reaches about 1 px above the summary box, and `elementFromPoint()` finds the summary there, so the hit region started 1.1 px above the drawn top edge. `line-height: 1.6` keeps the text inside the box.
- Under `updateElementGeometry()`, `getBoundingClientRect()` of a control inside a raised cutout or the turning page follows the plane: its centre was within 0.3 px of the drawn centre.
- A cutout facing away from the camera is parked off the canvas by `HTMLSurfaces`, so a closed book cannot be clicked through. Its unprinted back is a second mesh marked `noOcclude`, or its raycast hit would park the printed face too.
- In my headless test, a `MediaQueryList` for `prefers-reduced-motion` made while the module first ran never fired `change` when DevTools emulated the preference, while one made after `load` fired at once. The page listens on one made after load.
- `/shared/learn.js` only mounts the reduced motion notice for pages already in the generated `pages.js`. Until the build lists this page, the page adds its own `.motion-warn` and removes it as soon as the shared notice appears.

## Not verified

- Physical touch, hardware GPU frame pacing and the hit edges on Chrome 159 for Android (verified here only in headless SwiftShader with mobile emulation).
- Automated multi-second scroll jank budget (`npm run check:jank` requires Playwright, which is not installed in this environment).
- The social card capture at `1200x630` (`tools/social/capture-canary.mjs` is run by the verifier). A manual `1200x630` screenshot showed the book open at 72 degrees with every cutout upright.

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 7 checks passed (`756x820` canvas, `9.5 MB`, zero errors). One open angle slider raised three hinged HTML cutouts on synchronised fold angles (upright at 24, 46 and 70 degrees, resting at 72), and `elementFromPoint()` scans found the hit edges of buttons on the turning story page and on raised and tilted cutouts, and of a `<summary>`, within 0.8 px of their drawn edges at 40 and 72 degrees, with clicks updating each texture. Hit boxes trail the picture while a scene moves, so an overlay check needs a settled frame.
