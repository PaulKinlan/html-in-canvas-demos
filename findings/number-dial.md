# Three dials that are range inputs bent into a ring (`/number-dial/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px and 900 px wide, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is number-dial by Jhey Tompkins (jhey.dev), whose knob is also a range input. Bending the range's own picture round the knob, the three-dial faceplate and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A range picture copied into a plain canvas and bent round a ring in 56 slices | keeps its own fill colour | Live check: rgb(255,106,43) 12% round at value 3 of 10, rgb(59,59,59) 80% round. |
| A range drawn with no alpha into a square | takes a press anywhere in the square | Live check. Nothing below it. |
| `stepUp()` on a drawn range | the next paint event lists it in `changedElements` | Live check. |
| `drawImage(canvas)` inside the canvas's own paint handler | copies what has been drawn so far in that paint | Used for every paint of the page. |
| A wheel event over a drawn range | goes to the canvas, not the range | Scripted with the test browser's mouse. A pointer event at the same point went to the range. Not checked with a real trackpad. |
| `preventDefault()` on the range's `pointerdown` | stops the value jumping to the press | Scripted: a press with no move leaves the value as it was. |
| Arrow keys on the focused range | change the value by its step | Scripted: two right arrows on Bass went 1.5 to 2.5. |
| No API | plain range inputs with outputs |  |

## Things that bit

- The knobs were too big for 412 px. The radius is now 24% of a third of the width, with the ticks closer in.
- A drag that started near the middle switched to following the angle as soon as it left the middle, and jumped by a quarter turn. The mode is now chosen when you press.
- The wheel didn't work and scrolled the page, because wheel events go to the canvas. The canvas now handles the wheel and finds the knob under it.

## Not verified

- The feel of the rotary drag and the 4 ms vibration on the phone.
- The click sound on the phone (the test browser has no sound).
- A screen reader reading the bent ranges with `aria-valuetext`.

## For the index

- A wheel event over an element drawn in a canvas goes to the canvas, not the element under it, while pointer events go to the element (Chromium 157, scripted mouse).
- `drawImage()` of a drawable canvas inside its own paint handler copies the drawElementImage() draws made so far in that paint.
- The ranges are drawn from `captureElementImage()` pictures in the corner. That still moves each range's hit box there (measured on /number-roll/), so the alpha-0 draw over each knob comes last.
