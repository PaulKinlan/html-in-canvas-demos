# Sand that finds the words (`/sand-figures/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. On the phone (Chrome 161, dpr 3, 2026-12-23) it drew 38 frames a second at 1248 by 1920, with a slowest frame of 100 ms. The metal is now shaded at two pixels for each CSS pixel, which has not been measured there.

| Question | Result | Notes |
|---|---|---|
| Can a form's picture be the clamps of a vibrating sheet? | yes | One cell for every 2 CSS pixels, 900 steps a second. Ink holds the height at zero. |
| Does the sand spell the words with nothing else added? | no | Gaps narrower than about a quarter of a wave hardly move, so they fill in and a word is one block. |
| What fixes it? | extra shaking near the ink | A blurred copy of the ink sets a least amount of shaking for the free parts next to it. |
| Are the still lines in the right places? | yes, in one dimension | The live check runs the same rule on a string and compares it with the exact answer. |
| Does an edit move the sand? | yes | The clamps are read again after a `paint` event that names the form. |

## Things that bit

- Pushing grains away from a high heap by its slope made stripes, because the push overshot. A random step for grains in a high heap spreads them with no pattern.

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), the plate went black in patches. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.
- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- Speed on the phone after the metal was made cheaper: `sand-figures-perf` report.
- What the note sounds like.

## For the index

- An element's picture can be the boundary of a standing wave, and particles that only avoid movement will draw the element (Chromium 157).

## Open ideas

- Drive the sheet with the microphone, so you can sing at a form.
