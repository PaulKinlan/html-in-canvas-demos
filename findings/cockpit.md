# /cockpit/: a cockpit with a windscreen display

Built and measured 2026-12-23 in the headless test browser (Chromium 157, software rendering), at 412 px wide. Idea 29 of the ambitious list.

One `form drawable` of 400 by 400 CSS pixels is the dashboard. A WebGL shader bends it round the inside of a cylinder, reads the speed button's part of the same texture again as a head-up display, and reads the whole dashboard once more as a faint upside-down reflection. The road, weather and time of day are worked out in the same shader from the form's controls.

| What | Result | How it was tested |
|---|---|---|
| Tap the speed button on the dashboard | the units changed | Script with touch taps |
| Tap its copy in the windscreen | nothing changed | Script |
| Copy of an element's pixels under the pointer | only the canvas is found | Live check |
| Flat hit box on the curve | 93 of 128 places right | Live check, expected to fail |
| Hit box moved to each press (local matrix with slant) | 128 of 128, leaving out places within 1.5 px of an edge between buttons | Live check |
| Drag the speed range along the curve by touch | 45 to 82 | Script |
| Drag the windscreen by touch | steering moved, the page didn't scroll | Script |

## For the index

- An element shown twice with one interactive copy needs nothing special in WebGL: read its texture twice and call `updateElementGeometry()` for one of them.
- With the hit box moved under each press, places within about one CSS pixel of the edge between two buttons can still find the neighbour.

## Not verified

- Frame rate on the phone. The page sends `cockpit-perf`.
- Whether the display is readable in bright sun outdoors.

## Open ideas

- Tilt the phone to steer.
- A map on the touchscreen drawn from the road that's coming.
- A second display that takes presses, to compare the two.
