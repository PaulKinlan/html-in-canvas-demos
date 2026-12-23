# Thousands of lenses and one candle (`/candle-lenses/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. It drew 57 paints a second on my phone (Chrome 161, Android, 2026-12-23).

| Question | Result | Notes |
|---|---|---|
| Can a page be shown by turning lenses towards one light? | yes | After Daniel Rozin's One Candle Mirror. One texel for each lens holds its turn, its speed and its target. |
| What does each lens cost? | nothing much | One pass over the canvas for all of them. A pixel finds its lens in a hexagonal grid and evaluates the flame once. |
| Can it show small text? | no | Lenses are 8.6 px apart. White boxes in the form are drawn as brass plates with their text as it is. |
| Does the glow need care? | yes | Blurring straight from the full-size picture made stripes, because the lenses beat with the smaller grid. Averaging 16 samples for each small pixel first fixed it. |
| Does it stop drawing? | yes | 25 seconds after the last input, or at once with reduced motion. |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), most of the wall was black. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.
- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- Touch on the phone, beyond opening the page.

## Open ideas

- Two candles of different colours.
- Blow it out with the microphone.
- Show the camera, as the artwork does.
