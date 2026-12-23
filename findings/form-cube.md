# A cube of six forms (`/form-cube/`)

Added 2026-12-23. A 3 by 3 puzzle cube whose 54 stickers are `<button drawable>` elements in six fieldsets, drawn by one 2D canvas without perspective. Each face starts as a small form (keypad, notes, text styles, lights, a view pad, the cube's own moves). Layers turn by dragging a button or from buttons under the canvas. Solved, it opens out into a flat cross.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at scale 1 and 2.625, and 900 px wide.

| Question | Result |
|---|---|
| Can a 2D canvas draw a turning cube of live buttons? | Yes. Without perspective every face of every small cube is a parallelogram, so each button is one `drawElementImage(el, 0, 0, 80, 80)` under its own `ctx.transform()`. No WebGL |
| Does the hit box follow the parallelogram? | Yes. Live check: the middle and the far corner of a skewed button hit it, and its layout box (where nothing is drawn) does not |
| Can a moving button be pressed mid-turn? | Yes. A top-layer turn held at 0.50 rad (of 1.57), a touch tap at 2.625 scale on the drawn place of the top-left front button pressed it |
| Does the browser forget the old place? | Not always. Straight after a redraw in a new place, `elementFromPoint()` at a point the button had left still returned it in 3 of 4 runs. One attribute change, on the canvas or on the button, cleared it every time. The page toggles `data-moved` on the canvas on each frame that moved |
| Buttons facing away | Not drawing them leaves their last hit box. `updateElementGeometry()` with a matrix scaled by 0.001 (`park()` in `lib/stage-2d.js`) sends the press to the canvas instead |
| Can tab order follow the faces? | Yes. After each turn every button is moved with `moveBefore()` into the fieldset of its face, in reading order for that face. Tabbing after two turns went through top, front, right, back, left, bottom, nine buttons each, in the order they look |
| Does a focused button keep focus while it moves fieldsets? | With `moveBefore()`, yes, and it draws straight after. With `insertBefore()`, focus is lost |
| Tabbing to a hidden face | The page turns the view to show it (focusin handler). Verified for the bottom face |
| Do turns stay exact? | Yes. Positions and directions are whole numbers after each quarter turn. Four quarter turns of each of the 9 layers return to the start, and 40 random turns undone in reverse put all 54 buttons back |
| Jank and draw size | `check:jank` passes (4.8 MB of canvas, no GL context). `tools/draw-size/audit.mjs`: 0 draws with no size |

## Things that bit

- "Put it back" pressed while a mix was still running didn't put it back. The rest of the mix ran first, so the undo moves no longer matched (17 moves left in the history after pressing it at 0.6 s). It now drops the moves that are waiting. The undo button does nothing until a mix has finished, for the same reason (2026-12-23, C159).
- Painter's order while a layer turns: sort the small cubes first by which side of the turning plane they're on, as seen from the camera, then by depth. Depth alone is wrong for the middle of a turn.
- A drag that ends on a button also clicks it. The canvas swallows that click in the capture phase.
- "Mono" at 30 px didn't fit an 80 px button. The style and moves labels are 24 px.

## Not verified

- Anything on a phone: touch turns, `touch-action: none` on the buttons with `pan-y` on the canvas, and frame rate with 54 element draws a frame.
- A screen reader: whether fieldset legends and the regrouping read well. The order is right in the DOM.
- Sound of the notes face (no audio in the container).

## For the index

- Hit testing: a 2D `drawElementImage()` under an affine transform puts the hit box on the drawn parallelogram; mid-move taps reach the element (measured, C157, `/form-cube/`).
- Hit testing: after an element is drawn elsewhere, `elementFromPoint()` at its old place can still return it until an attribute changes anywhere in the canvas, here on the canvas itself (measured, C157, `/form-cube/`). Same family as the stale hit-test answer found on `/view-transitions/`.
- DOM: `moveBefore()` keeps focus on a drawable grandchild moved between fieldsets; `insertBefore()` drops it (measured, C157, `/form-cube/`).

## Open ideas

- A 4 by 4 cube, or a cube of one long form whose fields only line up when solved.
- Let the lights face play Lights Out on whatever face its buttons are on.
