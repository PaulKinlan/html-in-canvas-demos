# A box-shadow that's really a shadow (`/shadow-clay/`)

Added 2026-12-25. A calculator whose keys get their height from their computed `box-shadow`. A shader builds a clay surface from those heights and lights it.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a height be read from a shadow? | Yes. Half the blur, and negative for an `inset` shadow |
| Does a CSS transition press the clay? | Yes. The heights go down through zero at a quarter, half and three quarters of the way |
| Does the calculator work? | 7 × 85 = 595 by tapping |
| How fast is it? | 2.4 frames a second at scale 3 with a key pressed every 150 ms, then 3.7 after baking the texture and working out shadows at 1.1 pixels per CSS pixel. 4.4 while the sun moves |
| Does the page rest? | Yes. 0 frames in 1.5 seconds |

## Facts for the index

- A `box-shadow` with an outer and an inset entry on both sides interpolates entry by entry, so it can pass from raised to sunken.
- Coloured, half-clear CSS shadows came out too bright when blended as `c * (1 - a) + t.rgb`. Black ones didn't. I haven't found out why.

## Not verified

- Speed on a phone. The page sends `shadow-clay-perf` after 2.5 seconds.

## Open ideas

- `text-shadow` as letters pushed out of the clay.
