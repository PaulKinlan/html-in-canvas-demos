# A form that opens like a flower (`/falling-bloom/`)

Added 2026-12-23. A live form is the cloth of a silk flower lamp that falls, turns and opens flat. Folding it up brings down five others. After Shylight by Studio Drift.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can the form be used once the flower's open? | Yes, by touch and keyboard, with the element's own hit box. The cloth comes to rest flat, facing the viewer, with every texel where layout put it |
| Can it be pressed while it's folded? | No. The fieldset is `inert`, and a tap where the slider was changed nothing |
| Does `inert` change the picture? | No. 0 of 2,610 inked pixels differ |
| Does it stop? | Yes, 7 s after the button. 0 frames drawn at rest. With reduced motion it's open or folded with nothing in between |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), the flower had black and white wedges in it. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.

## Facts for the index

- `inert` on part of a drawable element doesn't change its picture (Chromium 157), so it can go on before an animation starts.
- `ElementGL` makes a canvas with no depth buffer. A multisampled renderbuffer with depth, blitted to a texture, gives a page depth and smooth edges on the same context.

## Not verified

- Speed on a phone. The page sends `falling-bloom-perf` after 2.5 seconds.

## Open ideas

- Each of the other flowers with a form of its own, and the one you tap comes down.
