# Snow that settles on the page (`/snowfall/`, `lib/page-scene.js`, `lib/sim-gl.js`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Is the alpha of an element with no background a mask of its letters? | yes | Live check: "Ho" at 60 px gave 1,824 solid, 5,913 empty and 343 part-covered pixels. |
| Does editing the text change the ground? | yes | A `paint` event names the element and the mask is made again. Changing "snow" to "slow" dropped the snow above the changed letter. |
| Does the simulation read pixels back? | no | Mask, grains and drawing are all textures in one context. |

## Things that bit

- A wind that varies across the page gathers flakes into columns. It varies with height and time only.
- Snow that may stand at two cells to one builds spires taller than the letters. Deep snow now packs down to about 14 cells.

## Not verified

- Speed on the phone. The page sends a `snowfall-perf` report after six seconds.

## For the index

- An element with no background is its own collision mask: its picture's alpha is solid only where there's text or a control (Chromium 157).
