# A tip receipt that throws banknotes when you send another (`/note-toss/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Note toss by Jhey Tompkins (jhey.dev). The receipt, the banknotes, the flutter and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A `drawImage()` copy of a drawn element, into a plain canvas and back | the same pixels | Live check: mean difference 0.00 of 255. |
| Recording 300 `drawImage()` copies against 300 `drawElementImage()` calls in one paint | about the same | 1.0 ms against 0.8 ms in the test browser. The drawing happens later and can't be timed without reading back a drawable canvas, so this was dropped as a check. |
| A toss at £10 | 9 notes thrown, turning and fluttering, landing on the counter | Screenshot at 700 ms. |
| No API | plain receipt, the button still works |  |

## Not verified

- Whether the copies are cheaper than drawing the element on the phone. The page sends its paint rate with `__gfx.report` after each toss, so `npm run reports` will have numbers.

## For the index

- Recording a drawElementImage() call costs about the same as recording a drawImage() call (Chromium 157, test browser). Any saving from copies is in the drawing that happens after the paint handler, which a page can't time without a readback.
