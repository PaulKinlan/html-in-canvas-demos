# An app bent to fit a round watch (`/round-watch/`)

Added 2026-12-23. A 300 by 480 scroll container (list, messages, timer, settings) is drawn into a round screen by one WebGL shader. An elliptical square-to-disc map turns rows into arcs along the rim, and a stretch makes the middle row the biggest. The bezel turns to scroll.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at scale 1 and 2, with touch.

| Question | Result |
|---|---|
| Is anything cut off? | No. All 360 points tested round the rim map to the edge of the app. A plain round crop of a square shows 78.5% of it |
| How big are the rows? | A 48 px row is 48 px tall in the middle and 21 px near the top (screen radius 150) |
| Does one flat hit box work? | No. The right row at 22 of 46 places |
| Does moving the hit box under the pointer work? | Yes. The right row at 46 of 46, with `updateElementGeometry()` and a matrix that puts the visible place under the pointer at its local size |
| Is `pointerdown` early enough for a tap? | Yes. Touch taps at the rim (0.7 of the radius) and in the middle pressed the row that was drawn there, and a checkbox and a text field took taps |
| Does the box scroll natively? | Yes. A touch flick scrolled it with inertia and the page didn't move. Each scroll raises a paint event, and the picture is copied again |
| Can a slider be dragged? | With a mouse, yes: 100 to 0 in one drag. The matrix stays fixed during the drag |
| Can the bezel scroll it? | Yes. It sets `scrollTop`, and a scroll from anywhere else turns the bezel |

## Things that bit

- The hit box is exact only at the one place it was moved for. Two fingers can't both be right.
- Clicks outside the round screen can still land on the app's box, which is a rectangle, so the canvas cancels them.

## Not verified

- A phone: speed, vibration, and a slider near the rim by touch. The page sends `round-watch-perf`.
- A real round watch. Wear OS has no browser that I know of with this API.

## For the index

- Hit testing: a curved map needs the hit box moved for each press. In `pointerdown` is early enough for the click that follows a tap (measured, C157, `/round-watch/`).
- Scrolling: a drawable `overflow: auto` box scrolls by touch while a shader shows it bent (measured, C157, `/round-watch/`).

## Open ideas

- A mesh of small hit boxes, if an element could have more than one.
