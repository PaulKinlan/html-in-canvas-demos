# Labels joined by gooey links (`/goo-labels/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is the Unstable Intention visual system by Keileth, featured on Memorables on 18 December 2026. The code and data are mine.

| Question | Result | Notes |
|---|---|---|
| `ctx.filter = 'url(#goo)'` on a drawable canvas, two discs 8 px apart | joined, hard edge | Live check: alpha 255 in the gap, 2 soft pixels on the row. |
| Discs 16 px apart with a 9 px blur | not joined | First version of the check. The alpha cut is 9 / 22. |
| A label drawn at a new place | hit box moves, tick kept | Live check. |
| Drag a ticked label away | the link snaps past 210 px | The box is unticked and the total changes. |
| Keyboard | works | Space ticks. Arrow keys move the label 24 px. |
| Idle cost | none after 8 s | The drift stops 8 s after the last touch. |
| No API | plain checkboxes | The total still adds up. |
| `npm run check:jank -- /goo-labels/` | passes | cls 0, scroll 0, focus moves 0, 9.6 MB, no WebGL context. Long tasks 5.9 s under 4x CPU slowdown before the idle stop: the blur is done in software there. |

## Things that bit

- The filter's blur is in the canvas's own pixels, so the page sets `stdDeviation` to 9 times the device scale each paint.

## Not verified

- Cost of the full-canvas blur on the phone while dragging.

## For the index

- An SVG filter in the page works as `ctx.filter` on a drawable canvas (Chromium 157).
