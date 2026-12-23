# Settings levels in depth (`/depth-levels/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, touch through CDP) on 2026-12-23. Not yet run on the phone.

Idea 66 ("Depth as hierarchy") in the ambitious experiences list. The question is whether the levels of a hierarchy can be stacked in depth with every level behind still live and pressable at its smaller size.

| Question | Result | Notes |
|---|---|---|
| A slider in an element drawn at 0.67, with a second element drawn over its lower part | the slider takes the press where it's drawn; the overlap goes to the element drawn last | Live check. |
| `ctx.filter = 'blur(2px)'` on a draw | the hit region stays the drawn rectangle | Live check. |
| Open Display, Night light, Schedule | four levels stacked, three behind | Scripted touch run, screenshot. |
| Drag the brightness slider two levels back | 100 to 46, and the whole canvas dimmed | Scripted touch run. |
| Tap the night light switch one level back | switched off, the warm tint went | Scripted touch run. |
| Tap the Settings title three levels back | back to Settings, the three in front flew off | Scripted touch run. |
| Tap the Settings heading as plain text | the tap went to the search box below it | Scripted touch run. Touch adjustment moves a tap on text near a control onto the control, more so at 0.55 scale. The titles are now buttons. |
| Pull the front level's handle down 160 px | back one level, no page scroll | Scripted touch run. The handle has `touch-action: none`. |
| No API | four plain sections | |

## Things that bit

- Closed levels kept the hit region of their last draw. They're now shrunk to a point with `updateElementGeometry()` (through `park()` in `lib/stage-2d.js`) and made `inert`.
- My first version brought a level forward on a tap on its paper. On a level far back the paper near the header is a few pixels from a control, and touch adjustment gave the tap to the control.

## Not verified

- On the phone: frame rate with four blurred draws while a level comes in, and whether the controls three levels back (0.55 scale) are big enough for a finger.
- Mouse and keyboard use were not scripted. Tab order runs through every open level, front and back.

## For the index

- Several drawable elements drawn at different scales and overlapping: each keeps its own hit region at its draw, and the one drawn last takes presses where they overlap. (Hit testing)
- Touch adjustment works on the drawn geometry: a tap on plain text a few drawn pixels from a control goes to the control. (Input)

## Fixed after review (2026-12-23)

- Back, then opening the same level again before it had finished leaving, left nothing in front: the level was still on the leaving list, so the paint loop sent it off and parked it. Opening a leaving level now takes it off the list and turns it round from where it is.
- Closed levels were parked in every paint. Parking moves a hit region, which raises another paint, so the canvas painted 60 times a second at rest. Each level is now parked once when it closes (measured: 0 paints in 2.5 s at rest).
