# Drag a live form or a playing video out of a canvas scene (`/cross-boundary/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

Idea 62 ("Cross the canvas boundary") in the ambitious experiences list. The question is whether one element can leave a canvas scene for the flat page in the middle of a drag, and come back, with its state intact.

| Question | Result | Notes |
|---|---|---|
| `moveBefore()` of a card out of a drawable canvas, with a focused textarea and a selection in it | focus, text and selection kept | Live check. |
| The same move with `appendChild()` | focus lost | Live check. |
| A muted playing video moved into a drawable canvas and out again with `moveBefore()` | still playing, time went on (0.26 s to 0.87 s over 0.6 s) | Live check. |
| An element moved into a drawable canvas with `moveBefore()`, then given `drawable` | drawn in the first paint after the move | Live check. `drawElementImage()` didn't throw. |
| A textarea on a card drawn with the isometric desk matrix | takes the press at its drawn place | Live check. |
| A mouse drag from the desk into the page, then typing, then a drag back | 4 moves, focus and selection kept on every one, the typed text came along | Scripted run (Playwright mouse). |
| Pointer capture on the grip while the grip's card is moved with `moveBefore()` mid-drag | kept: all 25 touch moves arrived, `lostpointercapture` fired only at the end | Scripted run (CDP touch events). The page didn't scroll. |
| No API | cards shown as plain HTML | |

## Things that bit

- The first drag back overshot the bottom of the desk, so the card went out into the floating layer again and was dropped in the page. The desk's drop area is the desk itself plus a margin, not the whole canvas.
- The grip's `pointerdown` has to call `preventDefault()`, or pressing it moves focus from the note to the grip and the point of the demo is lost.

## Not verified

- A touch drag on the phone, and whether the on-screen keyboard closes when the note crosses (focus is kept in the test browser).
- Video playback through a move on the phone, with hardware decoding.
- The stand-up and lie-down animations at the crossing on a real GPU.

## For the index

- `moveBefore()` keeps focus, the selection and video playback when an element leaves or enters a drawable canvas, and pointer capture on a moved element survives. A moved-in element can be drawn in the next paint. (Moving elements)

## Note on the jank guard

`check:jank` passes, but reports about 5.6 s of long tasks in a 6 s run while the video plays. `/video/` reports 10.4 s in the same run, so it comes from drawing a playing video in the software-rendered test browser, not from this page's own work.

## Fixed after review (2026-12-23)

- With both cards out, the tray grew until the desk was near the bottom of the screen. The tray now has a fixed height of 250 px and holds the cards side by side at 0.82 with CSS `zoom` (scripted: the desk didn't move with both cards in the tray).
