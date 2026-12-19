# A disclosure whose label breaks into letters (`/ascii-pill/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is ASCII Pill by Edoardo Lunardi, picked in `docs/ui-watch/2026-12-14.md`. The code and the recipe are mine.

| Question | Result | Notes |
|---|---|---|
| Opening a drawn `<details>` | picture taller on the next paint | Live check: 25 px to 105 px. |
| One draw under a clip of many 9 by 13 rectangles | only those cells drawn | Live check. |
| Closing | the panel leaves the picture at once | So the page keeps a `captureElementImage()` picture of the open details for the trip back, and closes it after. |
| Letters in the air | up to 840 | 131 paints in 2.18 s, longest gap 17 ms, test browser. |
| Readback | once a tap | Of a plain copy, on the first paint after `toggle`. |
| Keyboard | works | The summary opens and closes as normal. |
| No API | plain details |  |
| `npm run check:jank -- /ascii-pill/` | passes | cls 0, scroll 0, focus moves 0, 5.6 MB, 0 reads at load, no WebGL context. |

## Things that bit

- The character ramp index went past the end for cells with full cover and printed "undefined". It's clamped now.

## Not verified

- 840 `fillText()` calls a frame on the phone.
- A tap during the letters, before an opening has finished: the page closes with no letters then.

## For the index

- A closing effect on `<details>` needs a picture taken while it was open: the panel leaves the element's picture on the next paint (Chromium 157).
