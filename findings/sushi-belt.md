# A sushi belt on offset-path (`/sushi-belt/`)

Added 2026-12-25. Ten buttons ride round a rounded box on a CSS motion path. A shader draws a conveyor belt and a plate of sushi at each one.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Does `offset-path` work on a drawable's children? | Yes. The buttons, their price tags and their hit areas all went round |
| Can a moving button be pressed? | Yes. Three mouse clicks on moving plates put three dishes on the bill |
| Is the path the length it should be? | Yes. 720 steps round `inset(0 round 60px)` added up to within 4 px of the sum by hand |
| How fast is it? | 12 frames a second at 412 px, 13 at 320 px |
| Does the page rest? | Yes, with the slider at 0. It draws all the time while the belt's moving |

## Facts for the index

- `offset-path: inset(0 round Npx)` starts at the left end of the top edge, after the corner, and goes clockwise.
- `getBoundingClientRect()` is wrong for an element on a box-shaped `offset-path` until its `offset-distance` changes, in Chrome 159 and 162 Canary, with no canvas. `/sushi-belt/offset-path-rect.html` shows it, and `/friction/` has the entry.

## Not verified

- Speed on a phone. The page sends `sushi-belt-perf` after 2.5 seconds.
- Pressing a moving plate with a finger.

## Open ideas

- Two belts that cross.
- Tall plates that make the buttons stack.
