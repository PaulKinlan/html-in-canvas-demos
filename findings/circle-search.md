# /circle-search/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader, with a hit-box probe at `1280x900`. Credit: Android Circle to Search, [blog.google](https://blog.google/products/search/google-circle-to-search-android/), from item 3 of `docs/ui-watch/native-ui-backlog.md`.

The question: can a freehand lasso over an article inside a drawable `<canvas layoutsubtree>` dim everything outside the loop and then read the words, links and table cells inside it with `caretPositionFromPoint()` and `elementsFromPoint()`, the way Circle to Search does with pixels?

Yes. The article (paragraphs, a `<table class="data">`, an SVG chart in a `<figure>`, links and the lasso controls) is drawn into a 2D canvas each frame with `drawElementImage()`. When a loop closes, points on a grid inside the polygon go to `caretPositionFromPoint()`, which returns a text node and offset that I grow into a word, and to `elementsFromPoint()`, which names the link, cell or figure. A word counts when the point is inside the word's own box and the middle of that box is inside the loop; a cell counts when its middle is inside. Outside the loop a `saturation` fill greys the article and a radial gradient with ten hard steps darkens it, and a conic gradient rim turns round the loop. A loop is seeded round the stat line on load so the page and its social card show the effect at rest.

| Check | Result | Measured detail |
| --- | --- | --- |
| Draw and saturation composite | Pass | Fixture drawn with `drawElementImage()`, then a rectangle-minus-circle `saturation` fill: inside the circle `rgb(224,27,36)` (saturation `0.88`), outside `rgb(89,89,89)` (saturation `0.00`) |
| Hit-testable only once drawn | Pass | `elementsFromPoint()`/`caretPositionFromPoint()` top node: before any draw `CANVAS/CANVAS`; in the first `paint` event `CANVAS/CANVAS`; straight after `drawElementImage()` in the same task `P/CANVAS`; after `3` more frames `P/text` (a probe outside the test stage needed `1` frame) |
| DPR-scaled buffer | Pass | `924x1806` for `352x688` CSS px at DPR `2.625` (`1.67 MP`) |
| Caret route on the seeded loop | Pass | `845` points, `845` text hits from `caretPositionFromPoint()`, `609` inside a word box; words `1,284 moths of 96 species`; nothing from the title above or the paragraph below; `8.7` ms |
| Caret route against a Range walk | Pass | Caret route `5` words in `8.3` ms; Range walk `5` of `117` words measured in `0.3` ms; `5` shared, `0` on one side only (Jaccard `1.00`) |
| Drawn lasso on a cell and a link | Pass | Synthetic `pointerdown`, 40 `pointermove`, `pointerup` round the `212` cell gave `Elephant hawk-moth · Count: 212` in state and in the results panel; round the reserve link gave `https://www.nationaltrust.org.uk/visit/cambridgeshire/wicken-fen-nature-reserve` |
| Dimmer, ten steps and rim | Pass | Outside the loop (the figure) luma `218 -> 87`, saturation `0.15 -> 0.04`; inside luma `206 -> 206`; `20` distinct luma levels down the blank right margin; `44` of `72` rim samples saturated across `6` of 8 hue buckets |
| Hit testing on the page card | Pass | Card `688.0px` vs canvas `688.0px`; Reset, Clear and Read hit at their drawn centres with `0.00px` vertical offset; clicking the hit Clear removed the loop and Reset put it back. At `1280x900` the card and canvas were both `538x638` and the same three hit with `0.00px` |
| Reduced-motion determinism | Pass | `0` of `6674976` bytes differ between frames 0.7 s apart with reduced motion; `74395` bytes differ with motion on; `.motion-warn` shown and cleared |
| Still drawn | Pass | `100.0%` drawn; `lost=0`, `openSnapshots=0`, `wrongDraw=0`, no horizontal overflow (`412/412`), no script errors |

Outside the live checks, trusted input through DevTools (`Input.dispatchTouchEvent` with touch emulation, then `Input.dispatchMouseEvent`) drew a loop round the `187` cell. Both gave `Large yellow underwing · Count: 187` from `136` points in `1.7` ms, and the page did not scroll (`scrollY` stayed `429`). With touch emulation the page started in Read mode, a tap on Lasso armed it, and after the loop it was back in Read.

## Things that bit

- Before the canvas has drawn a child, hit tests at the child's text return the `<canvas>` itself, from both `elementsFromPoint()` and `caretPositionFromPoint()`. My first version seeded the loop inside the first `paint` handler before drawing and read `0` words from `472` points. `elementsFromPoint()` reaches the child in the same task as the first `drawElementImage()`, but `caretPositionFromPoint()` keeps returning the canvas for 1 to 3 more frames. The page now seeds after the first draw and retries the extraction (up to 8 times, 60 ms apart) when either route comes back empty.
- `caretPositionFromPoint()` snaps to the nearest caret even from blank space or the edge of a line, so a loop that grazed the lines above and below picked up whole words. With only a "point inside the word's box" rule, the first version read `19` words from the seeded loop (neighbours like "warm", "July" and "Most" among them) while the Range walk, which tests word middles, found `8` (Jaccard `0.42`). Requiring the middle of the word's first box to be inside the polygon as well brought the two routes into exact agreement (Jaccard `1.00`).
- `runTests()` keeps its test stage as a fixed box over the bottom 340 px of the viewport. `caretPositionFromPoint()` and `elementFromPoint()` only see the topmost box, so with the demo merely centred the caret route lost points under that box and a click through `elementFromPoint()` hit the stage instead of Clear. The checks now move the element being probed to the middle of the clear band before probing, and scroll back in the same task.
- `offsetLeft`/`offsetWidth` on a link that wraps across two lines describe a box wider than the card (`253 + 316` px in a `352` px card), so a test loop built from them sent most points off screen. I use the link's first client rect instead.
- An ellipse round a phrase that fills most of the card width either clips the first and last glyphs or runs off the card. A superellipse (exponent `0.62` on cosine and sine) hugs the phrase with `13` px to spare.
- Lasso mode needs `touch-action: none` on the article so a finger draws instead of scrolling, and at `412x915` the `688` px canvas covers most of the screen, so a reader scrolling past it would get stuck. On a coarse pointer the page starts in Read mode and Lasso lasts for one touch loop, then goes back to Read. A mouse wheel scrolls in either mode because nothing calls `preventDefault()` on it.
- The dimmer's blue tint (`rgba(12,12,28)`) kept saturation outside the loop at `0.08`; a near-neutral `rgba(10,10,16)` brings it to `0.04` and reads as a freeze.

## Not verified

- Physical touch drawing, palm rejection and frame pacing on Chrome 159 for Android. Only headless SwiftShader at `412x915` DPR `2.625` and trusted DevTools touch and mouse input were run.
- The automated scroll jank budget (`npm run check:jank` needs Playwright, which is not installed here). The rim turns in a `requestAnimationFrame()` loop whenever a loop is on screen and reduced motion is off.
- `caretRangeFromPoint()` as the caret route: Canary has `caretPositionFromPoint()`, so the fallback branch never ran.
- Screen readers: the results region is `aria-live="polite"`, but no assistive technology was run against it.
- The social card on a hardware GPU (`tools/social/capture-canary.mjs`); the page has no shader, so GPU NaN streaks do not apply, but the capture was not run by me.

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): `caretPositionFromPoint()` and `elementsFromPoint()` read text, links and table cells from an article inside a 2D `<canvas layoutsubtree>`, so a lasso returns real words instead of text recognition: `845` of `845` points in the seeded loop hit text and gave `1,284 moths of 96 species`, matching a Range walk exactly, and a loop round a cell returned `Elephant hawk-moth · Count: 212` from its headings. A canvas child is not hit-testable until the canvas has drawn it, and `caretPositionFromPoint()` reaches it 1 to 3 frames after `elementsFromPoint()` does. The checks harness's fixed test stage covers the bottom 340 px of the viewport, which hides points from `caretPositionFromPoint()` and `elementFromPoint()` in any page check that probes the demo.
