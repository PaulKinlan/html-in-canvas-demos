# A table that turns into a chart and a map while you use it (`/table-morph/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

Idea 59 ("Interactive transitions") in the ambitious experiences list. The question is whether a transition between two views can stay usable all the way through, which a view transition can't, because it animates pictures.

| Question | Result | Notes |
|---|---|---|
| A number input in a row drawn turned -90° | takes the press at its drawn place | Live check. |
| The same input at -45° and 0.8 scale (halfway through the turn) | takes the press | Live check. |
| Focus and value of an input while its row is redrawn at a new angle on 20 paints in a row | both kept | Live check. |
| `caretPositionFromPoint()` at a point on the turned row | returns the text node and the offset of the letter drawn there | Live check. So a caret can be placed through a canvas transform. |
| `getBoundingClientRect()` of a drawn, turned element | the box round its drawn picture (40 by 200 for a 200 by 40 row at -90°) | Live check. Its children's rects are also in drawn space. Use `offsetLeft` and `offsetTop` for places inside the element. |
| Typing into a row's number mid-morph | the bar or dot changes on the next paint | Scripted run: each paint reads the inputs. |
| No API | rows shown as a plain list | |

## Things that bit

- My first hit-test check mapped a point through the row's matrix using `getBoundingClientRect()` offsets. Those are already in drawn space, so the point was transformed twice and landed on the canvas. Offsets from `offsetLeft` and `offsetTop` fixed it.
- The focus check in the live checks moved focus on load, which the jank guard counts, so the checks wait for a tap.

- On the phone (Chrome 161, 23 Dec) pressing Table after Chart left the stage blank. The spring that settles the morph overshot below 0, `Math.floor()` picked step -1, and the paint threw on every frame (reported to `/api/reports` from the phone). The morph now clamps before choosing a step.
- A review on 23 Dec found that unticking cities broke the scale (bars were divided by the largest ticked value but not capped, so an unticked large value ran through the title), that two map rows ran off the right edge, and that Shetland was drawn under the title. Fixed: values are capped at the scale, the scale falls back to all rows when none is ticked, map rows are kept inside the canvas, and the coastline is clipped below the title.

## Not verified

- Dragging the morph sideways on the phone while a vertical drag still scrolls the page (`touch-action: pan-y` on the stage).
- Typing into a turned number input with the on-screen keyboard. The test browser has none.
- Frame rate on the phone while six rows are drawn with shadows during the morph.

## For the index

- `getBoundingClientRect()` of a drawn element returns its drawn box, including the canvas transform. (Hit testing)
- `caretPositionFromPoint()` maps a point on a turned drawn element to the text drawn there. (Text and selection)
