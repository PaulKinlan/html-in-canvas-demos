# A reef that grows from your words (`/coral-type/`)

Added 2026-12-23. A live heading is the ground that a reaction-diffusion pattern grows on.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can text be the ground that something grows on? | Yes. The Gray-Scott rule runs on a grid of 0.9 cells per CSS pixel, and the distance to the ink sets how fast the coral dies |
| Does it stay inside the letters? | Yes. In the live check, no square more than 12 outside the letter has coral on it |
| Is it the same speed everywhere? | It aims for 560 steps a second by the clock, with at most 14 for each picture. A slow device takes longer to grow it, and it gets the same reef |
| What if the words are too long? | The type gets smaller, down to 52 px, and past that the page says that the end is hidden |
| How much did drawing it at fewer pixels help? | At scale 3, while growing, the test browser went from 1.2 to 2.5 frames a second. The scene's at 1.9 pixels per CSS pixel, the grid went from 1.1 to 0.9, and the colonies and the skin are drawn once. I made the changes together |
| Does it stop? | It grows for 22 s of its own time, and stops 40 s after the last input |

## Facts for the index

- Scale both spreading numbers in a reaction-diffusion rule and the pattern gets finer or coarser on the same grid.

## Not verified

- Speed on a phone. On a device with Chrome 159 it drew 59 to 60 paints a second at 960 px wide, 2026-12-23. The page sends `coral-type-perf` after 2.5 seconds.

## Open ideas

- Bleaching, when the water gets too warm.
- A reef that carries on growing between visits.
