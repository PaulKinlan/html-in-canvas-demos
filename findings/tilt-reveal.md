# Tilt to swing a card open on the controls behind it (`/tilt-reveal/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at scale 2, touch through CDP) on 2026-12-23. Not yet run on the phone, so the tilt sensor wasn't tried; the slider stood in for it.

Idea 71 ("Tilt to reveal") in the ambitious experiences list. The question is whether tilting the phone can swing the top layer aside in perspective and leave the controls behind it live.

| Question | Result | Notes |
|---|---|---|
| A card drawn as 4 px source rectangle slices squeezed into half its width, then one whole draw at alpha 0 over that half | the squeezed button takes the press | Live check. |
| A back layer drawn, then the top card drawn narrower over its right part | the back layer's button takes the press on the left | Live check. |
| Tilt slider to -100 | card swung 1.2 radians on its right hinge; `elementFromPoint` at the bass slider found it | Scripted run, screenshot. |
| Drag the bass slider up by touch with the card swung | bass 6 to 10, bars on the card changed | Scripted touch run. |
| Tilt to +100, tap "Fog Bell" in the queue | the player shows Fog Bell | Scripted touch run. |
| Back to level, hit test where Fog Bell was | the player card's text | Scripted run. The queue is hidden and parked. |
| No API | three plain panels | |

## How it's built

- A swing from -1 to 1 comes from `deviceorientation` `gamma` relative to how the phone was held when Tilt was pressed, with 4° that do nothing, or from the slider. Full tilt is 1.2 radians.
- The card in perspective is a trapezoid, so its picture is drawn as 4 px source-rectangle slices, each scaled by `700 / (700 + depth)`. A source-rectangle draw moves the whole hit region to that slice, so a whole draw at `globalAlpha` 0 on the box the slices cover comes after them.
- Only the layer for the tilt's direction is drawn behind; the other is parked with `updateElementGeometry()`.

## Things that bit

- The page painted 60 times a second at rest. Two causes: the hidden layer was parked in every paint, and parking moves a hit region, which raises another paint; and a line of text in the card was written in every paint, and a text change in a drawn element raises another paint too. Both now happen only on a change (measured: 151 paints in 2.5 s before, 0 after).

## Not verified

- On the phone: that the sensor drives it, and the frame rate with about 75 slice draws a frame while the card swings.
- iPhone needs `DeviceOrientationEvent.requestPermission()`, which the Tilt button calls; not tried.

## For the index

- `updateElementGeometry()` and a text change inside a drawn element both raise a new `paint`, so doing either in every paint keeps the canvas painting. (Paint events)

- An element drawn in perspective needs slices, and the hit region needs a whole draw after them. A draw that took a projective matrix would do both. (API requests)
