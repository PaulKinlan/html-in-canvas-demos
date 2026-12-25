# A brass orrery that's set by a date input (`/orrery/`)

Added 2026-12-25. A `<input type="date">` sets a brass orrery drawn by a shader. A ring of month buttons is a second drawable element on its dial.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a date input drive a scene? | Yes. Filling in a date, tapping a month, turning the dial and Run all moved the planets and the field together |
| Are the planets right? | The Earth was at 180 and 0 degrees at the 2026 equinoxes, Venus and Mercury lined up with it on their transits of 2012 and 2019, and the moon was full at two eclipses of 2025, within the limits of the checks |
| Can a squashed element still be pressed? | Yes, with the same matrix passed to `updateElementGeometry()` |
| How fast is it? | 8 frames a second at scale 3 with Run on |
| Does the page rest? | Yes. 0 frames in 1.5 seconds after it stopped |

## Facts for the index

- An affine matrix that squashes an element in one direction keeps its hit test right.

## Not verified

- Speed on a phone. The page sends `orrery-perf` after 2.5 seconds.
- Android's date picker opening from a field in a canvas.

## Open ideas

- The moons of Jupiter, with a time input.
