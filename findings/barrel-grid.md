# A grid of cards on the inside of a barrel (`/barrel-grid/`)

Measured in Chromium 157 (headless shell, software WebGL, 412 px wide, mouse) on 2026-12-19. Not yet run on the phone.

The idea is Barrel Grid by Jhey Tompkins (jhey.dev). The cards, the matrices and the code are mine.

| Question | Result | Notes |
|---|---|---|
| `updateElementGeometry()` with a card's projected 4 by 4 matrix, 20 degrees round | the hit box is the projected card | Live check: hit at the projected middle (230, 100), not 80 px to its left. |
| A projection with an empty depth row | has no inverse | Live check: `inverse()` is all NaN. A constant of 1 in the depth row fixes it. |
| Tap the middle card with the mouse | it's chosen | Scripted: the canvas has the pointer captured, so a tap finds the card with `elementFromPoint()` and clicks it. |
| Drag 40% of the width to the left | the barrel turns and settles on a column | Scripted: yaw 1.963 after settling. |
| `updateElementGeometry()` on a canvas without `content="drawable"` | throws | Seen while building: a WebGL canvas needs the attribute too. |
| No WebGL or API | plain buttons in a grid |  |

## Things that bit

- The canvas first had only `layoutsubtree`, and every `updateElementGeometry()` threw.
- Dragging selected the cards' text, which then showed in the textures. `user-select: none` on the canvas and the cards.

## Not verified

- The frame rate on the phone while turning (up to 27 quads a frame, uploads only on change).
- Touch turning on the phone: the canvas has `touch-action: pan-y`, so a vertical swipe scrolls the page.

## For the index

- A perspective matrix built for WebGL works for `updateElementGeometry()` once it's taken from clip space to canvas pixels and is invertible: a projection with an empty depth row isn't (Chromium 157).
