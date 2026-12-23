# Dice on a character sheet (`/dice-sheet/`)

Measured in headless Chromium 159.0.8154.112 (software rendering, 412 px wide) on 2026-12-23. Not run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can `elementFromPoint()` find the live field under a drawn die? | yes | Live check: with `pointer-events: none` on the face the hit is the input under it, with `auto` it is the face. The page falls back to client rects when that part of the canvas is off the screen. |
| Can a cube's faces be HTML in a 2D canvas? | yes, without perspective | An orthographic view makes each face a parallelogram, which `ctx.transform()` can express. Up to 3 faces for each of 8 dice, so up to 24 `drawElementImage()` calls a frame plus the sheet. Perspective would need WebGL. |
| Can one element be drawn many times in one paint? | yes | Live check: 9 of 9 copies with different transforms are in the picture. |
| Does a value set by script restyle `:invalid` in the picture? | yes | Live check: `rangeOverflow` is true at once and the next paint event names the drawable element. No `input` event is raised, so the page sends one for its own listeners. |
| Are the dice fair? | yes | Node, 3 runs of 24,000 dice: chi-squared 3.0, 4.9 and 6.3 (5 degrees of freedom, 11.1 is the 5% limit), and 5.0 for 24,000 more at the final die size. No die stopped on an edge. Average throw 1.6 s. The live check repeats it with 2,000 dice. |
| Does it work by touch? | yes, by emulated touch | CDP touch: a flick from the tray threw all eight, a tap made one hop, dice were dragged between fields until the form was valid, and the submit button took a tap. The page didn't scroll and touching a die didn't focus the field under it. |

## Things that bit

- Three random turns one after another are not a uniform random rotation. Thrown from those, the 5 came up about 9% too rarely (72,000 dice, chi-squared 46 to 79). A uniform random quaternion fixed it.
- Dice collide as balls slightly larger than the cube, so two that stopped side by side overlapped and woke each other: 9 of 1,500 throws never stopped. A gentle touch on a stopped die now moves only the other one.
- Rounded corners on the face elements leave gaps along the cube's edges. A plain rounded square in the die's colour is drawn under each face.

## Not verified

- Frame rate on the phone (the page sends a `dice-sheet-perf` report after 4 s of moving dice).
- Real fingers: how a flick feels, and the on-screen keyboard over a number field.
- Vibration on landing.

## For the index

- `elementFromPoint()` goes through drawn elements with `pointer-events: none` to the drawable under them (Chromium 159).
- A cube of HTML faces can be drawn in a 2D canvas when the view has no perspective.
