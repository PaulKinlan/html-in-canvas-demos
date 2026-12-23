# A page as a city at night (`/type-city/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22.

| Question | Result | Notes |
|---|---|---|
| Do perspective hit boxes hold with a low camera that never stops? | yes | `updateElementGeometry()` is called in a capturing `pointerdown` listener, for where the camera is at that moment. The browser then resolves the press against the new box. |
| Does it need an update on every frame? | no | An update makes the browser paint the element again, so it is only sent on a press, or while a mouse moves (at most 11 times a second). |
| Is one flat hit box enough for things that stand up? | no | The slider thumb is drawn up to 66 px above its place. The press is traced down through the floors, and the whole form is put at the floor it meets. |
| Does an edit rebuild the city? | yes | The distance map is made again on the frame after a `paint` event that names the form: 13 small passes. |
| Is the text readable? | the heading from most heights, the labels only from higher up | The camera looks straight down while the heading has the focus. |

## Speed

- 41 frames a second on the phone (Chrome 161, dpr 3, 2026-12-22), slowest frame 141 ms. After that the city was made to draw itself smaller when it runs below about 50. That change has not been measured on the phone.

## Not verified

- Speed on the phone: `type-city-perf` report after 2.5 seconds of flying. Each pixel can take 88 steps, and 26 more for a reflection.

## For the index

- A hit box set in a capturing `pointerdown` listener is used for that same press, with a perspective matrix and a moving camera (Chromium 157).

## Open ideas

- Drive down the streets with the arrow keys, one line of text for each avenue.
