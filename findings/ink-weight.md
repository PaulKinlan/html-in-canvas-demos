# A book that balances on the weight of its ink (`/ink-weight/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

Idea 70 ("Ink has weight") in the ambitious experiences list. The question is whether a page can see where its own ink is and use it, which a script couldn't do from layout.

| Question | Result | Notes |
|---|---|---|
| "Harbour" at weight 400 and 800, Georgia 20 px, read from a `drawImage()` copy of the drawn pictures | 222 against 349 units of ink (1.57 times); Range box areas 1,474 and 1,672 px² (1.13 times) | Live check. The picture sees how heavy type is; the box hardly does. |
| An empty and a filled contenteditable page | 0.0 and 291 units | Live check. |
| A page drawn turned 20° | takes a tap at its drawn place | Live check. |
| The two starting pages | ink 441 left, 549 right (the right page has a picture made of CSS gradients); text boxes 3,200 px² left, 843 px² right | Scripted run. Text boxes alone would tip the book hard left. |
| Two paragraphs added to the left page | ink 650 left, 549 right; the book leans left (target -0.11 rad, reached) | Scripted run. |
| No API | pages shown as plain HTML | |

## How the reading stays inside the graphics rules

The pages are read only after an edit or a scroll, at most every 150 ms, never in a frame loop. The next paint draws both pages at half size in the canvas's corner, copies that corner with `drawImage()` into a plain canvas made with `willReadFrequently: true` (never the drawable one), reads the copy, and paints over the corner before the frame is shown.

## Things that bit

- The first picture on the right page, a dark gradient 92 px tall, outweighed all the text on the left, and the book sat at its limit whatever was typed. A lighter, shorter picture and reading at half size, not a quarter (thin text lost most of its ink when shrunk that far), gave a book that starts nearly level.
- My first lean was so steep that the book went off the side of a 412 px stage. It is now capped at 0.32 rad.

## Not verified

- Tilt on the phone: `deviceorientation` `gamma` taken off the lean, `beta` scrolling the pages. The test browser has no sensors.
- Whether the read after each edit costs a lost canvas on the phone. One read from a `drawImage()` copy lost nothing on the test phone before (docs/graphics-rules.md).

## For the index

- A drawn element's picture can be weighed by reading a `drawImage()` copy; bold type, headings and pictures with no text count, which text boxes can't measure. (Readback)

## Fixed after review (2026-12-23)

- With one page empty the book leaned so far on a 412 px screen that the other page went off the canvas. The book is now drawn smaller where it has to be, so it can lean 0.22 radians and stay on the canvas, and the lean is capped at what fits (scripted at 412 px with the left page empty: angle 0.220, whole book visible).
- With Tilt on, "No tilt readings came from this device." could stay after readings arrived. The first reading now replaces it.
