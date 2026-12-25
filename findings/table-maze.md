# A maze whose walls are a table's borders (`/table-maze/`)

Added 2026-12-25. A generated maze is written into an HTML table as cell borders. The page reads the borders back with `getComputedStyle()` for the ball and the shader.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can borders be walls? | Yes. The 80 cells gave 41 lines in the maze that was tested |
| Can it be solved? | A script that steered by tilting got the ball out in about 10 seconds with all 20 letters |
| Does dragging it scroll the page? | No. A touch drag on the board moved the page 0 px |
| Can the ball get through a wall? | No. It was pushed at one for five seconds at 900 px a second and stopped against it |
| How fast is it? | About 9 frames a second at scale 3 |
| Does the page rest? | Yes. 0 frames drawn when the ball's still and the board's level |
| With reduced motion? | The board doesn't lean. The ball still rolls |

## Facts for the index

- Walls with height come from one distance map and a ten-step walk for each pixel near a wall.

## Not verified

- Speed on a phone. The page sends `table-maze-perf` after 2.5 seconds.
- Tilting a real phone, the sounds and the vibration.

## Open ideas

- A maze built from a real table, where empty cells are the gaps.
