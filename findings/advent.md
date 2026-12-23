# An advent calendar with live doors (`/advent/`)

Added 2026-12-23. 24 paper doors over a winter picture, drawn by one WebGL shader. Behind each door is a small live part of a form. Each door is a drawable `<button>` that is never drawn, whose hit box is set by `updateElementGeometry()` to the door's 3D swing.

Measured in the test browser, headless Chromium 159.0.8154.112 with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Does a drawable child need to be drawn to take presses? | No. A `drawable` button in a 2D canvas that was never drawn had no hit box until `updateElementGeometry()` was called, and then took presses exactly at the box it was given and not at its old one (live check). The same held in a WebGL canvas with ElementGL, with the button never uploaded (scratch test) |
| Can a hit box be a 3D transform with perspective? | Yes. A box turned 60 degrees about its left edge with `m34 = -1/700` took presses at 70 and 108 px and not at 118 or 140 px. The predicted free edge is at 111.6 px (live check). A negative x scale (a door past upright) also works |
| Can 24 hinged doors each cut the hit box of what's behind them as they open partway? | Yes. With a door 57 degrees open, a row of `elementFromPoint()` probes across its cell found the door for the first 48 px (the shader's projected free edge is at 55 px) and the cell's content after that. A tap there opened the `<details>` behind it |
| Which hit box wins where a swung door lies over the next cell? | The door, which comes later in the DOM than the form and than the door to its left |
| Does a 2D canvas need the `canvasTransform` dictionary? | Yes. `updateElementGeometry(el, matrix)` with a bare DOMMatrix put the box at the element's layout box. `{ canvasTransform: matrix }` placed it |
| Does it hold still while it loads and its checks run? | Yes. `check:jank`: cls 0, scroll 0, focus 0, 1 GL context, 15.8 MB, 1.81 MP. `draw-size` audit: 0 wrong sizes |
| How fast is it on the phone? | Reported by Paul's phone (Android, Chrome 161, 23 Dec): 38 paints a second, 1.3 ms of script each, canvas 1248 by 2070 |

## Things that bit

- `updateElementGeometry()` threw "can only be called on an element's nearest ancestor canvas" for an element without the `drawable` attribute. The message doesn't mention the attribute.
- In a WebGL canvas the form had no hit box at all until `updateElementGeometry()` was called on it (`pageScene` does this for its element).
- Opening doors to 115 degrees hid a third of the cell to their left behind the door's back, and its hit box blocked the controls there. They open to 100 degrees now.
- The first version kept a cell `inert` until its door was 60 degrees open, so a press on the uncovered part of a half-open cell fell through to the form. A cell is now inert only while its door is under 20 degrees.

- After a touch drag there is no click, and after a mouse drag there is. The page waited for that click, so the first tap after pulling a door by touch did nothing. Found on review by sending touch through the DevTools protocol, and fixed.
- Without the API the cells stayed `inert`, so the plain HTML couldn't be used. Fixed.

## Not verified

- Pulling a door open by touch while the page still scrolls vertically (`touch-action: pan-y` on each door).
- The bell sound behind door 17.
- Screen reader output for the doors (`aria-expanded`, the locked doors' labels).

## For the index

- Hit testing: a `drawable` child never drawn takes a hit box from `updateElementGeometry()`; before that it has none. The transform may be 3D with perspective.
- Hit testing: in a 2D canvas pass `{ canvasTransform }`, not a bare matrix.

## Chromium bugs

- The error from `updateElementGeometry()` on an element without `drawable` says "nearest ancestor canvas", which points at the wrong cause.
