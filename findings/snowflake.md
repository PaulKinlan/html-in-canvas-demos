# A paper snowflake cut from a form (`/snowflake/`)

Added 2026-12-23. One live form is drawn twelve times on a round sheet, six copies mirrored. Fold it into twelfths (four animated folds), cut it with a finger and unfold it. Every copy takes a press.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide (C157). Nothing here has been run on a phone yet.

| Question | Result |
|---|---|
| Do four folds along the edges between pieces put all twelve pieces on the first one? | Yes. In plain script, each piece's composed reflection is a rotation by 30k degrees, mirrored when k is odd. 6 of the 12 end up turned over (live check) |
| Does a mirrored `drawElementImage()` give a mirrored hit box? | Yes. Two buttons A and B drawn with `setTransform(-1, 0, 0, 1, w, 0)`: `elementFromPoint()` finds B on the left and A on the right (live check) |
| Does a copy turned by 60 degrees get a turned hit box? | Yes (live check) |
| Of two draws of one element, which takes the press? | The last. Drawing them again in the other order from plain script, outside a paint event, moves the hit box at once (live check) |
| Does a clip cut the hit box? | No. A button clipped to its left half is still hit on its right half (live check). A press in a cut-out hole would reach the form, so the page checks the holes itself and makes the form `inert` for that press |
| Can every one of the twelve copies take a press? | Yes. With the copy under the pointer drawn last, `elementFromPoint()` found the right control at five points in every copy (60 of 60). Mouse clicks typed into copies 1, 2, 5 and 8. Touch taps (Pixel 7 emulation) pressed Send in copies 7 and 10, ticked the box in copy 3 and focused the field in copy 12 |
| Does the copy drawn last get the tap when the redraw happens in `pointerdown`? | Yes in the test browser, by touch emulation and by mouse. On a phone: not verified |
| Where does the caret go in a mirrored text field? | A tap at the end of the text in mirrored copy 12 put the caret at the end (selectionStart 9 of 9) |
| Does it stop drawing? | Yes. 0 paint events in a second at rest, 73 during the 2.8 s fold at device scale 2.625 |

## Things that bit

- A tap in a hole still sent the form when the text field had focus. Making the form `inert` takes the focus away, that repaints the form, and the end of my paint handler took `inert` off again before the click. The page now remembers that a press in a hole is under way (3 of 3 taps sent the form before, 0 of 3 after, 2026-12-23, C159, touch emulation).
- A second finger down while cutting joined its points to the first finger's, and the cut came out as a zigzag between the two. Only the first finger cuts now.
- The shared style sheet gives this canvas 12 px of padding and a border. The canvas grid starts inside the padding, and my mapping from the pointer used the border box, so presses landed on the wrong control in most copies. `padding: 0; border: 0` on the stage fixed it.
- Each hole has to be clipped out on its own (one `clip(path, 'evenodd')` per hole, with a big rectangle around it). One path with all the holes in it fills again where two holes overlap.
- No shader on this page, so the whole-number hash from PR 190 doesn't apply. The paper grain is random numbers made once in script.

## Not verified

- Taps on a phone. The first hit test of a tap happens before the `pointerdown` listener redraws, and only emulation was tried. The page writes which copy took each press under the canvas.
- Speed on a phone. Each frame of a fold draws the form twelve times, plus twelve fills for the shadow.
- At 412 px wide the open snowflake is 0.40 of the form's size, so the field is about 50 by 15 px. Whether that's usable by touch needs the phone.

## For the index

- Hit testing: a mirrored or rotated `drawElementImage()` gives a mirrored or rotated hit box (C157).
- Hit testing: a clip on a 2D draw does not cut the element's hit box (C157).
