# A form made of falling water (`/strobe-fountain/`)

Added 2026-12-23. The words of a live form are drops falling from 84 nozzles, drawn as they'd look under a light flashing in time with them. After Julius Popp's bit.fall. Nothing flashes.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can the words be read when they're only drops? | Yes at 92 px. A stem of the H has streams in it: 8 of the 84 go through the letter's two stems |
| Can a finger stop the water? | Yes, by touch. A sideways drag dried 1,978 of 16,384 texels, the page didn't scroll and nothing took focus. 2.5 s after letting go none were dry |
| Does the form still work? | Yes: typing, the range (negative values run it backwards) and the button |
| Does it stop? | Yes, 20 s after the last input. 0 frames drawn at rest. With reduced motion the drops hang still and the words don't fall |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), nothing changed in the first picture, but the splash round a finger used it. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.
- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Facts for the index

- Falling things are a shift if the vertical axis is time (the square root of the height). One small texture moved down by the same amount each step carries a dry patch at the right speed everywhere.

## Not verified

- Touch on a phone, beyond opening the page. The speed is known: 47 paints a second on my phone (Chrome 161, Android, 2026-12-23).
