# Paper verbs on a real form (`/paper-verbs/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, touch through CDP) on 2026-12-23. Not yet run on the phone.

Idea 60 ("Physical verbs") in the ambitious experiences list. The question is whether the things people do to paper (fold, peel, crumple, stamp) can be the commands of a real HTML form, done to the form's own picture.

| Question | Result | Notes |
|---|---|---|
| A `captureElementImage()` picture drawn after its field changed | still shows the old value: 210 pixels differ from the live form | Live check. This is the picture under the peeled corner. |
| An `inert` drawn form | takes no press: the hit test lands on the canvas | Live check. |
| Fold by 60 px (under 60%) | springs back, nothing sent | Scripted touch run. |
| Fold all the way with the form filled in | sent; the form resets and a blank one fades in | Scripted touch run. |
| Fold all the way with the form empty | not sent; the message is the browser's own `validationMessage` for the first bad field | Scripted touch run. |
| Peel past halfway after an edit | the values from before the edit come back | Scripted touch run. |
| Drag the stamp onto the form | red ink in the form's frame and the real Approved box ticked | Scripted touch run. |
| Drag by the top strip into the bin | the form crumples into tiles and resets; peeling the blank one brings the binned values back | Scripted touch run. |
| Vertical drags on the handles | the page didn't scroll (`scrollY` stayed at 600) | Scripted touch run. Handles have `touch-action: none`. |
| Vertical drag on the desk away from the handles | the page scrolled (600 to 785) | Scripted touch run. The canvas has `pan-y`. |
| No API | plain form | |

## How each verb is drawn

- Fold: the bottom half of a `drawImage()` copy of the canvas is scaled by the cosine of the fold angle about the middle line, with the back of the paper past 90°.
- Peel: a fold line moves in along the diagonal from the corner. Beyond it the previous version's captured picture is drawn with `drawElementImage()`, and the flap is the corner reflected across the line.
- Crumple: a 7 by 7 grid of tiles from the copy closes into a ball under the finger as it nears the bin.
- Stamp: an empty drawable element with its hit region on the drawn stamp.

## Things that bit

- My first version picked the verb from where the drag started on the canvas. On a phone the canvas has `touch-action: pan-y`, so a vertical drag on the fold strip would have scrolled the page. The handles are now elements inside the form with `touch-action: none`.
- The history has to record the blank form after a discard or a send, or peeling the blank form goes back two steps.

## Not verified

- On the phone: that the handles take the drag and the desk still scrolls, and the frame rate of the crumple (49 `drawImage()` calls a frame).
- Mouse use was not scripted for this page.

## For the index

- A `captureElementImage()` picture is a still of the element as it was, so it can show an earlier version of a form next to the live one. (Snapshots)
- `inert` on a drawn element takes it out of hit testing at once. (Hit testing)

## Fixed after review (2026-12-23)

- A touch the browser cancelled did the verb, because `pointercancel` shared the `pointerup` code. A cancel now springs the paper back.
- There was no way to send without dragging. The form now has a Send button, which also makes Enter send.
- Typing and binning within 600 ms left a pending save that added a blank entry after the bin, so the peel restored a blank form. The save timer is cleared on a bin and a send (scripted: type "X", bin at once, peel: "X" came back).
- Unticking Approved left the red stamp on the form. It now takes the ink off.
- A peel dropped a history entry without closing its picture. It now calls `close()`.
