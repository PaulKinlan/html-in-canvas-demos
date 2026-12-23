# A form in a snow globe (`/snow-globe/`)

Added 2026-12-23. The words of a live form stand inside a snow globe and the controls are on its base. 9,216 flakes are stirred when it's shaken, and settle on the ground and on the tops of the letters.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can a flake find the top of a letter from the element's texture? | Yes. It reads the alpha 2 px below itself and 5 px above. Once the water was calm all 9,216 flakes had landed, 1,704 of them on the letters |
| Does the snow fall when the letter is deleted? | Yes. 0.7 s after the heading was emptied, 5 of the 1,704 were left up there. There's no code for it: a landed flake asks the same question at every step |
| Do the flakes stay spread out in the water? | Yes, with the curl of the noise. With plain noise they bunched into streams. The live check measures the flow in and out of 400 squares: under 1e-9 for the curl, 0.20 for the plain noise |
| Can you shake it by touch, and does the page stay put? | Yes. A sideways drag stirred the water to its limit and the page didn't scroll |
| Does it stop? | Yes, 22 s after the last touch. 0 frames drawn at rest. With reduced motion the flakes are drawn already settled |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), the globe and most of its base were black or white. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.
- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Facts for the index

- The focus underline of the heading is in the picture too, so snow settles on it.
- Shaking moves the drawing and not the element, so the hit boxes stay where they are.

## Not verified

- Speed on a phone. The page sends `snow-globe-perf` after 2.5 seconds.

## Open ideas

- Shake the phone to shake the globe (motion sensor, needs a permission on some phones).
