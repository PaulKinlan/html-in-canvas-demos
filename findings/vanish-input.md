# A text field that burns away when you send it (`/vanish-input/`)

Measured in Chrome Canary 161.0.8200.0 (headless, SwiftShader software rendering, 412 by 915 CSS pixels, device scale 2.625) on 2026-12-04, with `verify-batch.mjs`. Not yet run on A159.

The idea is Rauno Freiberg's Vanish Input (https://rauno.me/craft/vanish-input, listed in `public/elsewhere/entries.json` as `rauno-vanish-input`). The code is mine. I didn't read the original source.

| Question | Result | Notes |
|---|---|---|
| Live checks | 8 of 8 pass | No script errors, 0 lost canvases, 0 wrong-size draws, 0 open snapshots, page 412 px wide (no overflow). |
| Canvas size | 998 by 1,050 (1.05 MP) | For 380 by 400 CSS px. 4.4 MB in canvases on load, 34.8 MB while the checks had their fixtures up. |
| Glyph texels from one copy of the field | works | "vanish me": 1,327 texels darker than 120 in a 406 by 84 plain copy. Empty field: 0. |
| A send | works | "bring the blue umbrella": 3,128 texels, 2,613 embers. Field value empty, chips 0 to 1. |
| The live field after a send | clean | A copy of the field in the next paint, taken before the embers are drawn: 0 dark texels. |
| Reads of the drawable canvas | 0 | Guard's `copyReads` unchanged over a send, 1 read of the plain copy, `frequentDrawable` 0, unasked GPU readbacks 0. |
| Card height against the canvas | equal | Fixture 330 of 330 px, demo 400 of 400 px. The card gets `--card-w` and `--card-h` from script, not `inset: 0`. |
| Hit testing of the bottom row | 0 px offset | `elementsFromPoint()` on a fixture and on the demo's own card: Send button at its centre and 1 px above its bottom edge, the form 4 px below it, the field where it's drawn. |
| Reduced motion | same frame twice | Two fresh fixtures sending the same line: hash `a903bcfc` both times, 1,665 embers, 47,446 warm pixels, 1.3 s in. |
| Ember draw cost | 0.34 ms a frame | 2,600 embers at scale 2.625 on a plain canvas, in software. |
| Reduced-motion notice | added and removed | `.motion-warn` present with `prefers-reduced-motion: reduce`, gone with `no-preference`. |
| No API | plain HTML | `toPlain()` from `lib/stage-2d.js`. Sending still adds a chip and clears the field. Not run in this pass. |

## Things that bit

- `devicePixelContentBoxSize` reported 380 by 400 under CDP device emulation at scale 2.625, so `lib/stage-2d.js` sized the canvas at scale 1 and the field was blurred. A second resize observer in the page sets the size from `devicePixelRatio` when the two differ by more than a pixel. On a real phone they should agree, and then it does nothing.
- With more dark texels than the 2,600-ember limit, letting the letters go one ember at a time left them dotted before they burnt. The unburnt text is now a device-scale crop of the field (a second `drawImage()` copy, never read), drawn behind a cut that crosses the text in 0.55 s, and embers start only behind the cut.
- My first "field is clean" check read 749 dark texels after a send. It was reading the crop of the old text drawn over the empty field. The check now copies the field in the paint before the embers and the crop are drawn.
- In the headless tab the `change` event of `matchMedia('(prefers-reduced-motion: reduce)')` came after the 250 ms the harness waits, and the page had about 7 animation frames in 2 seconds. A 200 ms timer that reads `.matches` now adds and removes the notice as well.
- `learn.js` adds its own reduced-motion notice only for pages in the generated `pages.js`. The page sets `<meta name="reduced-motion" content="none">` so there is never a second notice, and adds and removes its own `.motion-warn`.
- Before the checks waited for a tap, a screenshot showed a check fixture at full strength over the demo, though the test stage has opacity 0.02. I didn't isolate whether a drawn canvas ignores its ancestor's opacity. The checks now wait for a tap (`<meta name="checks" content="tap">`), because they read pixels from GPU canvases.

## Not verified

- Physical Chrome 159 on Android: paint rate with 2,600 embers, the copy at full speed, touch typing, IME and the on-screen keyboard's Send key (`enterkeyhint="send"`).
- `npm run check:jank` and `node tools/draw-size/audit.mjs`. Playwright isn't installed here, so neither was run.
- The plain HTML fallback without the API.
- What a screen reader says when a chip is added. The list has no live region, so the demo lines don't speak every few seconds.

## Open ideas

- Burn only the selected part of the text, using the field's `selectionStart` and `selectionEnd` to pick the texels.
- A `<textarea>` with several lines, burning line by line from the bottom.
- Let the embers settle into the new chip, so the letters land where the sent message appears.

## For the index

- Forms: a live text field in a 2D canvas can be sent and burnt off in place from one `drawImage()` copy of its text box into a plain canvas, with 0 reads of the drawable canvas (C161 Canary, 2026-12-04).
- Graphics rules: under CDP device emulation `devicePixelContentBoxSize` gave CSS pixels at scale 2.625. Size the canvas from `devicePixelRatio` as well when the two disagree.
