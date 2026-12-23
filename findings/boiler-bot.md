# A robot with its controls on its back (`/boiler-bot/`)

Measured in headless Chromium 159.0.8154.112 (software rendering, 412 px wide, device scale 1) on 2026-12-23. The frame rate is also from the phone.

| Question | Result | Notes |
|---|---|---|
| Do hit boxes hold on panels that move and turn every frame? | yes | The Measure button walks the robot in a circle with the hologram open and calls `elementFromPoint()` at the middle of every visible control in every frame, worked out from the drawing matrix. 1,400 of 1,400 right over 200 frames, twice. The controls moved about 1 px a frame on average, because the camera follows the robot. Faster movement wasn't measured. |
| Is the hit-test cache a problem while they move? | not seen | No attribute was toggled in that run. The point asked about moves with the control, so it doesn't test a finger that stays still while a panel moves under it. |
| Does `updateElementGeometry()` take a perspective matrix? | yes | Live check: a button leaning away from the viewer. Points just inside its four corners hit, and points beside the narrow end, inside its unleaned box, don't. |
| Does something solid in the scene block a tap on a panel behind it? | no | With a wall panel moved down behind the robot's hat, `elementFromPoint()` on the hat returned the button behind it. The browser knows the hit boxes and nothing about the depth buffer. In the game the panels hang above the hat. |
| Which panel wins where two overlap? | the later element | The panels are in the page from the furthest to the nearest. |
| How often is a panel's texture copied? | only when it changes | 144 uploads for nine panels in 696 frames of play. The gauge is changed in steps of 0.1. |
| Does it play by touch? | yes, by emulated touch | CDP touch from start to finish: steering pad, coal, lamp, wheel, oil, whistle. The page didn't scroll. |

Script in the paint event: 0.8 to 1.0 ms a frame on average. That leaves out the drawing itself, which happens later.

**On an Android phone (Chrome 161, reported by the page on 2026-12-23): 73 paints a second**, 0.7 ms of script a frame, canvas 1248 by 1808.

## Not verified

- Hit boxes on the phone. The Measure button sends a `boiler-bot-hits` report.
- A finger that stays still while a control moves under it.
- A real gamepad, and a screen reader.

## For the index

- Hit boxes from `updateElementGeometry()` with a perspective matrix hold on panels that move every frame: 1,400 of 1,400 in Chromium 159.
- WebGL depth doesn't affect hit testing. A mesh drawn in front of a live control doesn't stop a tap on it.
