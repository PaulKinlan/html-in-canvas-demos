# Interest pills that fly from a picker into a profile card (`/profile-pills/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Tinder Profile Details by PORTO ROCHA, found on Memorabl.es. I worked from its description and stills; the layout, the springs and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A label drawn 160 px from its last place, rotated 0.2 rad | takes the tap there | Live check. The hit was the label. A label click moves focus, so the check clicks the checkbox directly; the mouse run shows the label click ticking it. |
| The hit box from one paint to the next | follows the draw | Live check: after a second draw at the right, the left place hits the canvas. |
| Five pills ticked by mouse at their drawn places | all five land on the card, the rest disable | Scripted run with real mouse clicks. |
| Card height set from the paint handler | applies next frame | The card is one frame behind the pills when it grows a row. |
| No API | card and pills as plain HTML |  |

## Things that bit

- `all: revert` on the textarea and selects also reverts `box-sizing`, so `width: 100%` plus padding ran past the card. Put `box-sizing: border-box` back after `all: revert`.

## Not verified

- Catching a pill mid-flight with a finger on the phone.
- Screen reader reading the chosen pills inside the "Interests" group. The labels sit outside the group in the DOM, so the group lists them with `aria-owns`; not checked with a screen reader.

## For the index

- Labels that are direct children of the canvas can be laid out twice by the page (two flow layouts) and moved between them with springs; the label's own click still ticks its checkbox at the drawn place.
