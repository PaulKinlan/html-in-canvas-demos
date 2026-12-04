# Hidden-text dust (`/spoiler-dust/`)

Measured in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Credit: Telegram's hidden-text effect ([Telegram blog](https://telegram.org/blog/reactions-spoilers-translations)) and Artem Novichkov's iOS rebuild with `CAEmitterLayer` ([artemnovichkov.com](https://artemnovichkov.com/blog/spoiler-view)), found in `docs/ui-watch/native-ui-backlog.md` (P1, item 1).

The question: can one ElementGL WebGL 2 fragment shader sample `uTex.a` only inside the `Range.getClientRects()` boxes of `<span data-hidden>` ranges, so dust comes from live glyphs and scatters from a tap, while the text stays native, selectable and readable by screen readers?

Yes. The chat card has no CSS backgrounds behind its text: the shader paints the message bubbles from `offsetLeft`/`offsetTop`, so inside a hidden range the texture alpha is glyph coverage and nothing else. Each frame the page sends up to 16 line rectangles from `Range.getClientRects()`, measured against the card's client box and divided by its scale, with a reveal progress, a tap point and a reach for each. Inside them the shader drops the text and draws particles from a hashed grid of 2.4 px cells in three layers. A particle exists only if `uTex.a` at its home (or 1.6 px either side of it) is above 0.3. The tap scatter is a radial push plus stretch, which can be inverted, so each pixel walks back to a home position, checks a 3 by 3 block of cells there and maps each candidate forwards to get a round dot. A reveal wave from the same point lets the text back in.

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | Fixture card with a hidden span, a textarea and a button uploaded `683x395`, `gl.getError()=0` |
| DPR-scaled buffer | Pass | `924x1181` for `352x450` CSS px at DPR `2.625` (`1.09 MP`); card texture `924x1181` |
| Dust only from glyph alpha | Pass | 30 px red word, Range box `70.7x35.0` widened to a `200x37.0` hidden rectangle. Hidden: `5138` dust px on the word, `0` on the blank `120.3 px`, `0` red text px. Revealed: `5857` red px, `0` dust px |
| Radial scatter from the tap | Pass | Reveal 0: `5000` dust px, `0` more than 4 px outside the range, mean `29.9 px` from the tap. Reveal 0.45: `8550` dust px, `4213` outside (`711` behind the tap), mean `56.3 px` |
| Live tap and composer | Pass | Click on the first hidden range landed at card `100.0,108.1` (expected `100.0,108.1`), target 1, progress 1 after `1350 ms`, 1 line rectangle; sending `||dust test||` added a hidden span, rectangles `4 -> 5`; all put back |
| Hit testing | Pass | Card `450px` vs canvas `450px` (rect diff `0.00`); Reveal all (the bottom control), Send and the textarea hit at their drawn centres with `0.00px` vertical offset; scroll restored in the same task |
| Reduced-motion determinism | Pass | `0` of `1189440` bytes differ across two pairs of frames at `uClock=0` (reveal 0 and 0.4); `13508` dust px; `.motion-warn` shown and cleared |
| Canvas smoke check | Pass | `sd-canvas` `924x1181` (`1.09 MP`, `8.3 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, no horizontal overflow (`412/412`), `100.0%` drawn |

## Things that bit

- Opaque message bubbles made `uTex.a` equal to 1 across every hidden range, so there was no glyph shape to sample. I made the bubbles transparent in CSS and paint them in the shader from `offsetLeft`/`offsetTop`. The plain HTML fallback puts the backgrounds back with `.is-plain`.
- Sampling alpha at the particle's home alone traced each letter as a dotted outline, and the hidden words could be read through the dust. Taking the largest of five taps (the home and 1.6 px either side of it) widens the cloud to cover the strokes. The spaces between words still stay empty.
- A fragment shader can't loop over particles that have flown 50 px or more. A radial push plus stretch from the tap is invertible, so each pixel walks back to a home and checks the 3 by 3 cells around it. Drift plus dot radius stays under one 2.4 px cell so that search sees every dot at rest. Three layers at different speeds give the cloud depth without a per-particle speed, which the inverse could not undo.
- A synthetic `MouseEvent` truncated a fractional `clientY`: my first tap check expected card `y=108.1` and got `107.1`. The check now dispatches whole pixels.
- `ElementGL` is the one WebGL context a page may hold and it has one fragment program. The backlog's route (instanced particles through transform feedback) would need a second program, so I used a hashed field in the one fragment shader.
- An ease-out cubic tween faded the dust before it had flown far. An ease-out quad over 1200 ms with the fade starting at progress 0.4 leaves the burst visible.

## Not verified

- Physical touch, text selection by long press and a real screen reader reading the hidden words on Chrome 159 for Android. Only headless SwiftShader at `412x915` DPR `2.625` was run. A probe there counted about 14 to 17 animation frames a second at rest and 10 to 11 during a reveal burst, with sibling browsers running at the same time. Hardware GPU frame pacing is not measured.
- The automated scroll jank budget (`npm run check:jank` needs Playwright, which is not installed here).
- The 2D `drawElementImage()` fallback, which covers hidden ranges with a dotted box and only runs where WebGL 2 `texElementSubImage2D()` is missing.
- What a screen reader announces for a hidden range. The words are ordinary text, so I expect them to be read out while the dust covers them; a test with TalkBack would confirm it.

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04), text and WebGL: dust drawn only where `uTex.a` is ink inside `Range.getClientRects()` boxes put `5138` dust pixels on a hidden word and `0` on the blank part of the same rectangle, with no text pixels leaking. A tap scatter at reveal 0.45 moved `4213` dust pixels outside the range. The element has to have transparent backgrounds behind its text for texture alpha to equal glyph coverage. All 8 checks pass on a `924x1181` canvas (`1.09 MP`, `8.3 MB`), with the bottom controls hit at `0.00px` offset.
