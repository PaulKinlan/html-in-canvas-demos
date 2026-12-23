# A ball that rolls up the controls (`/roll-up/`)

Measured in headless Chromium 159.0.8154.112 (software rendering, 412 px wide, device scale 1) on 2026-12-23. The frame rate of the game is also from the phone.

| Question | Result | Notes |
|---|---|---|
| How many live elements on a turning sphere can be drawn and hit tested? | at least 400, no limit found | The page's Measure button: a ball covered in 34 by 20 px buttons turned for 40 frames, then `elementFromPoint()` at the middle of each one facing the viewer. See below. |
| Does the hit region follow an element round the ball? | yes | Each element is drawn with `ctx.transform()` into a parallelogram, and `drawElementImage()` puts its hit region there. No hit testing code in the page. |
| Does an element that isn't drawn keep its hit region? | yes | Live check: a button left out of a paint is still hit where it was. `updateElementGeometry()` with a scale of 0.001 puts it away. |
| Does it work by touch? | yes, by emulated touch | CDP touch: steering picked up 29 of 31 pieces in 9 s, a tap on a button stuck to the ball counted, a drag on the ball turned it, Shake put everything back. The page didn't scroll. |
| Can the keyboard reach the far side? | yes | Focusing a control on the back of the ball (z -0.65) turned the ball to bring it to the front (z 1.00), with no page scroll. |

| Buttons on the ball | Drawn a frame | Script to draw, median | Frame | Hit test |
|---|---|---|---|---|
| 25 | 11 | 0.2 ms | 16.7 ms | 10 of 10 |
| 50 | 22 | 0.3 ms | 16.7 ms | 20 of 20 |
| 100 | 47 | 0.5 ms | 16.7 ms | 40 of 40 |
| 200 | 96 | 0.8 ms | 16.7 ms | 81 of 81 |
| 400 | 190 | 1.4 ms | 16.7 ms | 152 of 160, the other 8 less than 2 px from the edge of the neighbour that got the hit |

At 400 the misses depend on the angle the ball stopped at: 5 to 22 of about 160 over six angles, every one of them a neighbour on top less than 2 px away.

The script time leaves out rasterising and compositing, which happen after the paint event. The frame time includes them, but it can't go under one screen refresh.

**On an Android phone (Chrome 161, reported by the page on 2026-12-23): 118 paints a second** while rolling with 9 pieces on the ball, 0.5 ms of script a frame, canvas 1248 by 1808.

## Not verified

- The table above on the phone. The Measure button sends a `roll-up-bench` report.
- Shaking the phone (`devicemotion`, three jolts over 16 m/s2 inside a second). Only the Shake button was tested.
- Text entry with the on-screen keyboard on something stuck to the ball, and the native pickers for the date, time and colour inputs.
- A real gamepad.

## For the index

- 400 live elements on a turning sphere in one 2D canvas hit test correctly in Chromium 159, to within 2 px.
- `elementFromPoint()` can return a neighbour drawn on top whose edge is less than 2 px from the point (1.86 px at most in 6 runs of 400 buttons). Rounding to whole pixels is the likely cause; not traced.
