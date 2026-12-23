# Glass that focuses light into a page (`/caustic-type/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22.

| Question | Result | Notes |
|---|---|---|
| Can a surface be found that focuses light into an element's picture? | yes | Monge-Ampère as a run of Poisson equations, each one multigrid V-cycle, in R32F textures. |
| How sharp is it? | a 28 px label reads easily | Grid of 512 by 640. A test outside the browser at 256 across left small text fuzzy. |
| How many corrections does an edit need? | about 130 | 250 more made no difference I could see. At about 70 on a slow frame rate parts of letters were still missing. |
| Does it need a readback? | no | The average brightness is found with three small passes. |
| Does the form take input where its light lands? | yes | Real touch: replace the heading, tap the slider, tick the checkbox. |

## Things that bit

- Half float textures can't hold the surface: neighbouring heights differ by far less than their size.
- A caret blink is an edit, so the surface is corrected again at each blink.
- Three colours for the rainbow showed as three separate copies of each letter. Six colours that add up to white look continuous.

## Speed

- 35 frames a second while it moves on the phone (Chrome 161, dpr 3, 2026-12-22), slowest frame 100 ms. After that the light was made to land on a smaller target while it moves. That gave 39 (2026-12-23), slowest frame 50 ms. The whole scene is now drawn at 1.8 pixels for each CSS pixel while it moves, and at full size when it stops. That has not been measured on the phone.

## Not verified

- Speed on the phone: `caustic-type-perf` report after 2.5 seconds of movement.
- Whether every phone GPU can render to R32F. Without it the page falls back to plain HTML.

## For the index

- An element's picture can be the input to a solver that runs on the GPU over many frames, with each `paint` event giving it a new target (Chromium 157).

## Open ideas

- Write the surface out as an STL file and mill it in acrylic.
