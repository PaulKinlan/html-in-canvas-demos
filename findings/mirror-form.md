# Use a form through its reflection, a loupe or a map (`/mirror-form/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

Idea 61 ("Operate through a reflection") in the ambitious experiences list. The question is whether several live copies of one form can all be used, including one that is mirrored.

| Question | Result | Notes |
|---|---|---|
| A checkbox drawn with `scale(-1, 1)` | takes the press at its drawn place | Live check. |
| A text field in a copy zoomed 2.1 times about a point | takes the press | Live check. |
| A circular clip around the draw | doesn't clip the hit region: a point outside the circle still hits the field | Live check. The loupe takes presses only inside its glass because the page decides that. |
| Touch taps on the mirror's "Beard trim" and the map's "Wash" | each toggled the real checkbox | Scripted run (CDP touch). The capture-phase `pointerdown` moved the region first. |
| Mouse click on the mirror's "Wash" | toggled it | Scripted run. The region is moved on hover for a mouse, because `mousedown` is aimed with `pointerdown`. |
| Mouse drag of the slider's reflection 48 px to the right | the real value went from 4 to 1 | Scripted run. The press is mapped back through the flipped matrix, so the thumb moves the way a reflection would. |
| Typing after a click in the mirror's name field | went into the real field ("Anastasia") | Scripted run. |
| No API | one plain form | |

## Things that bit

- A scripted click on the original's "Beard trim" did nothing. The point was on the loupe's rim, which is the handle for moving the loupe, so the press went to the drag. Not a fault, but a loupe left over a control does block it.

## Not verified

- Dragging the loupe and the mirrored slider by finger on the phone.
- Whether the on-screen keyboard and the text caret look right when the focused field is the mirrored one.

## For the index

- A clip around `drawElementImage()` doesn't clip the hit region. (Hit testing)
- Presses are mapped back through a mirrored (negative scale) draw, including range drags. (Hit testing)

## Fixed after review (2026-12-23)

- A first drag on the slider in the mirror or the map did nothing. The press that moves the hit region already belongs to the canvas, so the range never starts its own drag. The page now sets the slider from the pointer in the copies, mapped back through the copy's matrix (scripted touch: mirror 4 to 8, map 8 to 9, map dragged back 9 to 2).
- Dragging the loupe down scrolled the page, because the canvas has `touch-action: pan-y`. A touch that starts on the rim, or on the slider in a copy, now cancels its `touchstart` (scripted touch: loupe moved 120 px, page scrolled 0). `pointercancel` ends the drag.
