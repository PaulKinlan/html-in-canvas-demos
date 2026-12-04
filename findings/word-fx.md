# Message effects on single words, in a live text field (`/word-fx/`)

Measured in Chrome Canary 161.0.8200.0 (headless, SwiftShader software rendering, 412 by 915 CSS pixels, device scale 2.625) on 2026-12-04, with `verify-batch.mjs`, and again at 1280 by 900, scale 1. Not yet run on Chrome 159 for Android.

The idea is the per-word text effects in iOS 18 Messages (Bloom, Ripple, Jitter, Explode, Nod and Shake, https://www.apple.com/newsroom/2024/06/ios-18-makes-iphone-more-personal-capable-and-intelligent-than-ever/) and SwiftUI's `TextRenderer`, which draws text per line, run and glyph (https://developer.apple.com/documentation/swiftui/textrenderer, WWDC24 session 10151, https://developer.apple.com/videos/play/wwdc2024/10151/). It is item 5 in `docs/ui-watch/native-ui-backlog.md`. The code and the curves of each effect are mine, guessed from Apple's videos.

| Question | Result | Notes |
|---|---|---|
| Live checks | 11 of 11 pass | No script errors, 0 lost canvases, 0 wrong-size draws, 0 open snapshots, page 412 px wide (no overflow). 11 of 11 at 1280 by 900 too. |
| Canvas size | 998 by 1,313 (1.31 MP) | For 380 by 500 CSS px. 5.2 MB in canvases on load, 41.6 MB while the checks had their fixtures up. 640 by 500 at 1280 by 900. |
| Glyph slices from `Range.getClientRects()` | works | Seeded words "flat", "huge", "shaking", "no excuses", "harbour", "six": 4, 4, 7, 9, 7 and 3 slices, one per visible grapheme. 34 glyphs stamped a frame. Keyed texels per element 864, 1,271, 2,003, 2,434, 2,968. |
| Spans added to the composer | 0 | 0 element children in the field after mount, after tagging and after sending. A `MutationObserver` on the field saw 0 mutations over a tag. |
| Explode moves the drawn pixels | works | Clock frozen. Bright texels in the box of "flat": 862 at rest, 0 at 1.2 s. Around it: 2,380 to 3,830. |
| Paint-over matches the bubble | within 0 | The painted-over box against the drawn bubble, rgb(44,44,46). The fill uses the most common colour in the copy, not the CSS value. |
| Bloom grows the word | works | Bright texels in the box around "huge": 1,777 at rest, 4,364 at 0.9 s. |
| Tagging a selection | works | `setBaseAndExtent()` over "blue", then the Bloom button: tag `bloom 9-13`, 4 slices. |
| A selection over a tagged word | browser draws it | 4 glyphs stamped with no selection, 0 while "blue" was still selected after tagging, 0 while "lu" was selected. |
| Sending keeps the effect | works | New `<li>` with 1 text node and `data-fx="shake 9-13"`, 4 slices, 1,782 texels of the bubble changed between 0 s and 0.035 s. Field empty. |
| Card height against the canvas | equal | 0.3 px off on the fixture, 0.1 px on the demo (fractional layout). 0.0 px at 1280 by 900. The card gets `--card-w` and `--card-h` from script, not `inset: 0`. |
| Hit testing | 0.00 px offset | `elementsFromPoint()` on a fixture and on the demo: Send, the field and the last effect button at their centres, the button 1 px above its bottom edge, and not 4 px below. The demo was scrolled into view and back in the same task. |
| Reads of the drawable canvas | 0 | Guard's `copyReads` unchanged over a tag and a send, 2 reads of the plain copy (one per change), `frequentDrawable` 0, unasked GPU readbacks 0. |
| Reduced motion | same frame twice | Two fresh fixtures held still: hash `2c1e8ba3` both times, 34 glyphs stamped. At scale 1: `343b4d88` both times. |
| Effect pass cost | 0.11 ms a frame | Average over 30 paints, 0.20 ms worst, 34 glyphs at scale 2.626, in software. Paint-over and stamp only, not `drawElementImage()`. |
| Hardware GPU | 11 of 11 pass | Same harness with the SwiftShader flags removed, on this Mac's default GPU backend: same slice counts, Explode 862 to 0, reduced-motion hash `4c65cfc2` both times. The page has no shader, so there is no NaN risk to check. |
| Reduced-motion notice | added and removed | `.motion-warn` present with `prefers-reduced-motion: reduce`, gone with `no-preference`. |
| No API | plain HTML | `toPlain()` from `lib/stage-2d.js`. Sending still adds a message with `data-fx`. Not run in this pass. |

## How it is built

- The `<form>` card is the one drawable child of a 2D canvas, drawn once per paint with `drawElementImage(card, 0, 0, w, h)`. No other element is drawn with `drawElementImage()`, so no hit box is moved.
- A tag is a start and end offset into the element's text. The composer moves them along on each `input` by comparing the text before and after. A sent message holds them in `data-fx`.
- When an element's box, text, tags or pause state change, the area around its tagged glyphs is copied out of the drawable canvas with `drawImage()` into a plain canvas made with `willReadFrequently`, read once with `getImageData()`, and keyed: the distance of each texel from the drawn background towards the text colour becomes alpha. The result goes into a small atlas canvas with `putImageData()`.
- Every frame, after the card is drawn, each tagged word's line boxes are filled with the drawn background colour and each glyph is drawn back from the atlas with one `drawImage()` under its own transform.

## Things that bit

- The brief asked for a `<p class="motion-warn" hidden>` that is shown and hidden. The harness counts any `.motion-warn` in the page, hidden or not, so the notice is added and removed instead, and it stands aside if `learn.js` ever mounts its own `aside.motion-warn`. The page has `<meta name="reduced-motion" content="none">` so `learn.js` doesn't add a second one.
- My first device-scale check sampled the field 6 px in and 3 px down from its corner and read the card through the rounded corner, rgb(11,11,14). It now samples the middle of the left padding: rgb(28,28,30), the CSS colour.
- My first selection check found 0 glyphs stamped after tagging. `setBaseAndExtent()` on the fixture field didn't give it focus, so the caret wasn't moved past the word and the selection still covered it, which pauses the word by design. The check now reads the count with the selection, without it, and with a smaller selection inside the word.
- A thread aligned to the bottom, as in Messages, left the top half of the card empty in the 412 by 915 screenshot. It is aligned to the top now, and old messages are removed until the thread fits its box, not only past five messages, because a long message wraps to three lines.
- The sampled colour of the blue bubble moved between rgb(10,132,255) and rgb(13,134,255) from run to run, depending on where the sample landed. I didn't find out why. The paint-over takes the most common colour of each copy, so it doesn't depend on the CSS value.
- Slices are keyed to alpha because a slice cut straight from the canvas is an opaque box of bubble colour. I didn't build that version, but a box scaled by Bloom to 1.85 times would cover the letters on each side of it.
- The effect pass is cheap: the cost is in the readback when the text changes, which in the composer is once per keystroke. I didn't time it.

## Not verified

- Physical Chrome 159 on Android: touch selection handles over a canvas, whether a tap on an effect button keeps the on-screen keyboard up (it cancels `pointerdown`), Enter from the keyboard's Send key (`enterkeyhint="send"`), IME composition (the word should pause while `compositionstart` is active), and the readback cost per keystroke.
- The caret-in-word pause. It needs the field to have focus, and the checks don't call `focus()`.
- `npm run check:jank` and `node tools/draw-size/audit.mjs`. Playwright isn't installed here, so neither was run.
- The plain HTML fallback without the API.
- Emoji, right-to-left text and joined scripts inside a tagged range. Grapheme boxes in Arabic would cut joined letters, and keying by one channel would turn a colour emoji into a white one.
- What a screen reader says. The effect is only in `data-fx`, which isn't exposed to assistive technology.

## For the index

- `/word-fx/` (motion): per-word iOS 18 Messages effects on a live `contenteditable` composer and its sent bubbles, from per-grapheme `Range.getClientRects()` boxes, with 0 spans added. 11 of 11 checks in Canary 161.0.8200.0 at scale 2.625 and at 1280 by 900.
- Glyph boxes from `Range.getClientRects()` on text inside a `layoutsubtree` canvas line up with the drawn glyphs: a paint-over of those boxes left 0 bright texels and matched the drawn bubble to within 0.
- One `getImageData()` of a plain `drawImage()` copy per change of text is enough to animate per glyph at 0.11 ms a frame in software, with 0 reads of the drawable canvas.
- A selection or caret in a tagged word is a reason to hand that word back to the browser's drawing, so the native highlight and caret are never cut up.

## Open ideas

- The same slices as quads in `ElementGL`, with a shader for the Bloom glow.
- Tap a sent bubble to replay its effect once, as Messages does, instead of looping.
- Use `captureElementImage()` of the card for the copy and compare its cost with the readback.
