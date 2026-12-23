# Light slow enough to watch (`/slow-light/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can an element's picture set how fast a wave goes at each point? | yes | One cell for each CSS pixel, 480 steps a second, three waves in one float texture. |
| Is bending, reflecting or splitting written anywhere? | no | They come from the wave slowing down where there is ink. |
| Is the delay in the glass right? | yes, in one dimension | The live check runs the same rule along a line and compares it with the exact answer for the grid. |
| Is the split into colours realistic? | no | Real glass differs by about 1% from red to blue. Here it is up to about 25%, so that it shows at this size. |
| Does an edit move the glass? | yes | The map is drawn again after a `paint` event that names the form. |

## Things that bit

- The film of where the light has been is far brighter at the lamp than anywhere else. It is drawn on a log scale.

## Not verified

- Speed on the phone: `slow-light-perf` report after 2.5 seconds.
- A GPU with no 32 bit float targets. The page shows the plain form by the same route as a missing API, and this was not run.

## For the index

- An element's picture can be a refractive index: a wave equation whose speed comes from the ink bends, reflects and disperses at the letters (Chromium 157).

## Open ideas

- Lenses and mirrors as draggable elements, to build an optical bench from form controls.
