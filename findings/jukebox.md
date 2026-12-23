# /jukebox/: a jukebox

Built and measured 2026-12-23 in the headless test browser (Chromium 157, software rendering), at 412 px wide and device scale 2. Idea 25 of the ambitious list.

An `<ol>` of eight records. Each item has a title strip (`button drawable`) and a round label (`div drawable`) with text and a checkbox. The canvas draws the vinyl, the arm and the cabinet. The tonearm is an invisible `input type=range` drawn turned along the needle's path. 2D canvas only.

| What | Result | How it was tested |
|---|---|---|
| Label drawn at 200 degrees a second | works, 0 resizes in 30 draws | Live check, script |
| Checkbox hit box follows the turn | 24 of 24 angles | Live check |
| Text found under the pointer at 0, 90 and 200 degrees | whole words at each angle | Live check with `caretPositionFromPoint()` |
| Select the title with a mouse drag, stopped | the whole title, with the highlight in the canvas | Script |
| Tap the spinning checkbox, toggled by `click` | 0 of 4 | Script with touch taps |
| The same, toggled on `pointerdown` | 4 of 4 | Script |
| Drag the turned range with a mouse | the song moved to 31 seconds | Script |
| 48 second tune, `OfflineAudioContext` with about four nodes for each note | 4,008 ms | Live check, one run |
| The same kind of tune, samples worked out in JavaScript | 97 ms | Live check, one run |

## For the index

- A `click` on an element that turns at 200 degrees a second misses, because the press and the release are tested at different places. Toggle on `pointerdown` and cancel the click that may follow.
- An element's text can be hit tested and selected at any rotation of a 2D canvas.

## Not verified

- Selecting the label's text with a long press on the phone, and where the handles go.
- Frame rate, sound and dragging the tonearm by touch on the phone.

## Open ideas

- Scratch the record: drag the vinyl and move `currentTime` with it.
- Let people type a title strip for their own audio file.
