# A required checkbox you tick by sliding a puzzle piece home (`/puzzle-captcha/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, mouse) on 2026-12-19. Not yet run on the phone.

The idea is Puzzle Captcha by Jhey Tompkins (jhey.dev). The postcard, the form, the expiry and the code are mine. It isn't a real test for robots.

| Question | Result | Notes |
|---|---|---|
| A draw clipped to a jigsaw path | puts pixels only inside the path | Live check: alpha 255 in a tab and the square, 0 beside the square. |
| The piece at the gap against the whole postcard | the same pixels | Live check: mean difference 0.0 of 765 over 120 points. |
| A required checkbox whose `click` is cancelled | stays unticked, form invalid; `checked = true` from script makes it valid | Live check. |
| Tap the drawn checkbox, then drag the drawn range's thumb to the gap with the mouse | the box ticks | Scripted with the test browser's mouse: value 517, mode done. |
| No API | a plain form, the checkbox ticks normally |  |

## Things that bit

- The range and the button were drawn wider than their CSS width, which stretched the thumb and the text. Their widths are now set to the drawn size, only when the card's size changes.
- The form was taller than the canvas once the puzzle opened. The canvas is 540 px tall.

## Not verified

- Dragging the thumb by touch on the phone (`touch-action: none` is on the range).
- A screen reader with the checkbox whose click is cancelled. It has `aria-expanded` and `aria-controls` pointing at the postcard.

## For the index

- One element drawn twice, once whole and once clipped to a path, gives a cut-out and a piece that match pixel for pixel (Chromium 157).
