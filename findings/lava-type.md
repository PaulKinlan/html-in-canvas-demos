# A form in molten rock (`/lava-type/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. It drew 58 paints a second on my phone (Chrome 161, Android, 2026-12-23).

| Question | Result | Notes |
|---|---|---|
| Can ink be a source of heat that outlives it? | yes | Ink holds the heat texture at about 0.95. When a word is deleted its heat stays, runs on and cools. |
| Can one value give the colour, the crust and the light? | yes | Colour is a power curve for each of red, green and blue. Cracks open to a width set by the heat. An eighth-size blurred copy of the glow lights the rock. |
| Do labels stay readable? | only with help | Lava from the slider ran over the button's label. In the bottom 140 px it now runs at 12% of the speed and cools four times as fast. |
| Is the crust worked out every frame? | no | Two layers of Voronoi plates are drawn once at setup, as a distance to the nearest crack. |
| Does it stop drawing? | yes | 40 seconds after the last input. |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), nothing changed in the first picture, but the Erupt wave used it. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.
- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- Touch on the phone, beyond opening the page.

## Open ideas

- Lava that piles up behind words, using height as well as heat.
- Rain on it, with steam.
