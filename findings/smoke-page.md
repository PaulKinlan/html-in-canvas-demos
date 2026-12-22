# A page that turns to smoke (`/smoke-page/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

The fluid is Jos Stam's "stable fluids" with vorticity confinement.

| Question | Result | Notes |
|---|---|---|
| Can a page go through a fluid simulation and come back sharp? | yes | The fluid carries a map of where each point started. The shader reads the form's current picture through it. |
| Does the map get back to exactly zero? | yes | Live check, the shader's settling lines run in JavaScript: 300 px reached 0 in 2.5 s. |
| Do edits show while the page is in pieces? | yes, by construction | Typing and sliding each raise a `paint` event that names the form (live check). |

## Not verified

- Speed on the phone: `smoke-page-perf` report after 2.5 seconds of drawing.
- Hit boxes stay at the form's laid-out place, so a control that has drifted is pressed where it belongs and not where it is.

## For the index

- Effects that carry an element about should carry coordinates and not colours, so the element's text is never resampled.

## On the phone

2026-12-22, Android Chrome 161, 1248x1860 canvas: 50 paints a second, 0.6 ms of script each. That figure included any time at rest, so the drawing rate is at least that.

One push in the Play animation was added once a frame, so the smoke rose faster on a faster screen. It now follows the clock.
