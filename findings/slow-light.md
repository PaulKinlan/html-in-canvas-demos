# Light slow enough to watch (`/slow-light/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. On the phone (Chrome 161, dpr 3, 2026-12-23) it drew 51 frames a second.

| Question | Result | Notes |
|---|---|---|
| Can an element's picture set how fast a wave goes at each point? | yes | One cell for each CSS pixel, 480 steps a second, three waves in one float texture. |
| Is bending, reflecting or splitting written anywhere? | no | They come from the wave slowing down where there is ink. |
| Is the delay in the glass right? | yes, in one dimension | The live check runs the same rule along a line and compares it with the exact answer for the grid. |
| Is the split into colours realistic? | no | Real glass differs by about 1% from red to blue. Here it is up to about 25%, so that it shows at this size. |
| Does an edit move the glass? | yes | The map is drawn again after a `paint` event that names the form. |

## Things that bit

- The film of where the light has been is far brighter at the lamp than anywhere else. It is drawn on a log scale.

## Found in the review of 2026-12-23

- The dither used the old `fract(p * vec2(123.34, 456.21))` hash, missed by the fix that went round the other pages. Neighbouring cells can round it differently on a phone GPU, which showed as a line down the page on /aurora-type/. It uses the whole-number hash now. Not yet looked at on the phone.
- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- A GPU with no 32 bit float targets. The page shows the plain form by the same route as a missing API, and this was not run.

## For the index

- An element's picture can be a refractive index: a wave equation whose speed comes from the ink bends, reflects and disperses at the letters (Chromium 157).

## Open ideas

- Lenses and mirrors as draggable elements, to build an optical bench from form controls.
