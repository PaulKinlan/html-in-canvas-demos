# Writing Tools rewrite glow (`/rewrite-glow/`)

Measured in headless Chrome Canary `161.0.8207.0` (2026-12-08) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`) on SwiftShader WebGL. Credit: Apple Intelligence Writing Tools ([Apple Newsroom](https://www.apple.com/newsroom/2024/10/apple-intelligence-is-available-today-on-iphone-ipad-and-mac/)), listed in `docs/ui-watch/native-ui-backlog.md` (P2, item 6).

The question: can one `ElementGL` canvas snapshot a live `<textarea>` with `captureElementImage()` before swapping its text, upload that snapshot into a second texture and close it immediately, then run a per-line iridescent blur and spark sweep while keeping typing and buttons hit-tested?

Yes. Before changing `textarea.value`, the page calls `canvas.captureElementImage(card)`, allocates `uPrevTex` from `canvas.getElementImageDefaultSize(card)`, uploads the `ElementImage` directly with `gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, snap)` and calls `snap.close()` in a `finally` block so `openSnapshots` returns to `0` at once. The page then swaps the text (trying Chrome's built-in `Rewriter` API when ready, or deterministic local rewrites otherwise) and waits for the next `paint` event to upload the new card state into `uTex` before starting the sweep. Because the `<textarea>` background is transparent in canvas mode and the shader draws the rounded editor box behind it, texture alpha inside `uEditorRect` is glyph coverage alone. Each line band staggers its diagonal wave front across the active wrapped lines, blurs the old glyphs with alpha-weighted straight-alpha taps ahead of the front, scatters twinkling sparks along the iridescent ribbon, and settles into the crisp new glyphs behind it.

| Check | 412x915 (DPR 2.625) | 1280x900 (DPR 1) | Measured detail |
| --- | --- | --- | --- |
| Texture upload | Pass | Pass | Fixture with `<textarea>`, `<output>` and `<button>` uploaded `735x447` (`280x170` desktop), `gl.getError()=0` |
| DPR-scaled buffer | Pass | Pass | Mobile `927x1183` for `353.1x450.5` CSS px (`1.10 MP`, `8.8 MB`); desktop `518x450` (`0.23 MP`, `1.9 MB`); both under `4 MP` |
| `captureElementImage()` + immediate `close()` | Pass | Pass | `route=captureElementImage`, `683x315` (`260x120` desktop), `openSnapshots=0`, `gl.getError()=0` |
| Mid-sweep cross-fade and wave front | Pass | Pass | At `uProgress=0.5`: behind wave `rgb(28,232,255)` cyan, front `rgb(176,240,249)` (`maxLum 255`), ahead `rgb(255,42,60)` red, `openSnapshots=0` |
| Live typing, Concise and Undo | Pass | Pass | Typed text rewritten by Concise (`Concise · local`), Undo restored exact text, `openSnapshots` `0` mid and end |
| Hit testing (`elementsFromPoint`) | Pass | Pass | Card `450px` vs canvas `450px`; mobile max offset `0.6 px` (`textarea` `0.0,-0.1`, `Rewrite` `0.0,-0.4`, `Concise` `0.2,-0.4`, `Friendly` `-0.6,-0.4`, `Undo` `-0.4,-0.4`); desktop max `0.5 px`; scroll restored |
| Reduced-motion determinism | Pass | Pass | `0` of `728280` bytes differed at DPR `2.625` (`0` of `105600` at DPR `1`); `.motion-warn` shown on `reduce` and cleared on `no-preference` |
| Canvas smoke check (`stillDrawn`) | Pass | Pass | `100.0%` drawn, `lost=0`, `openSnapshots=0` (`6` made, peak `1`), `wrongDraw=0`, `overflow=0` (`412/412` and `1280/1280`), `peakMB` `10.59 MB` mobile / `2.25 MB` desktop |

## Things that bit

- `gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, snap)` accepts an `ElementImage` directly in Chrome Canary `161.0.8207.0` (`gl.getError() === 0`), whereas `gl.texImage2D(..., snap)` throws `TypeError` and `plain2dCtx.drawElementImage(snap, ...)` throws `InvalidStateError` ("The source was captured from a different canvas"). Also `ElementImage` only exposes `close()` and `constructor`, with no `.width` or `.height`, so texture storage has to be sized from `canvas.getElementImageDefaultSize(cardEl)` before calling `texElementSubImage2D()`.
- At fractional DPR `2.625`, a `1px` border on the `452px` viewport box quantized to `2` device pixels (`0.7619` CSS px), leaving a `450.48` CSS px content box. `ElementGL`'s `ResizeObserver` sized the backing buffer to `Math.round(450.48 * 2.625) = 1183`, while integer `canvas.clientHeight` rounded to `450` (`Math.round(450 * 2.625) = 1181`), which tripped a strict `<= 1 px` check against `clientHeight`. Comparing against `getBoundingClientRect()` fixes the check without loosening real DPR sizing.
- `texElementSubImage2D()` delivers straight alpha, so blurring old glyphs with an ordinary box average darkened their edges against transparent `rgb(0,0,0,0)` texels. Weighting each tap's RGB by its alpha and dividing by the summed alpha kept the dissolving text bright.
- Estimating line count from `textarea.clientHeight / lineHeight` painted glowing wave bands across blank rows beneath a short paragraph. Counting wrapped lines across the old and new text and fading the ribbon below `lineCount * lineH` keeps the empty area below the draft calm.

## Not verified

- Real Android phone (Chrome 159) touch typing, software keyboard resize behaviour, text selection handles, IME composition and hardware GPU frame pacing during a sweep. Only headless SwiftShader in Chrome Canary `161.0.8207.0` was measured.
- Chrome's built-in `Rewriter` API path (`window.Rewriter` was `undefined` in headless Chrome Canary `161.0.8207.0`, so only the deterministic local rewriter ran).
- The 2D `drawElementImage()` fallback route (only runs when WebGL 2 `texElementSubImage2D()` is absent) and live `webglcontextlost` recovery under real GPU memory pressure.
- The automated scroll jank harness (`npm run check:jank` requires Playwright, which isn't installed in this environment).

## For the index

Chrome Canary `161.0.8207.0` (2026-12-08), `captureElementImage()` and WebGL: `gl.texElementSubImage2D()` accepts an `ElementImage` directly (sized via `getElementImageDefaultSize()`) and closes it immediately so `openSnapshots` stays `0`, while `texImage2D()` throws `TypeError` and drawing the snapshot into a different 2D canvas throws `InvalidStateError`. All 8 checks pass at `412x915` DPR `2.625` (`927x1183`, `1.10 MP`, `8.8 MB`) and `1280x900` (`518x450`, `0.23 MP`, `1.9 MB`), with the `<textarea>` and all four action buttons hit within `0.6 px`.
