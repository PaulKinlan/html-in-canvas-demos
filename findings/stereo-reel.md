# /stereo-reel/: a stereo reel viewer

Built and measured 2026-12-23 in the headless test browser (Chromium 157, software rendering), at 412 px wide and device scale 2. Idea 27 of the ambitious list.

Seven scenes, each four to six `div.layer drawable` boxes of 360 by 320 with a depth. Each layer is drawn once for each eye with `drawElementImage()`, shifted by its depth. 2D canvas only.

| What | Result | How it was tested |
|---|---|---|
| One element drawn twice in a frame | both pictures appear, only the second has a hit box | Live check |
| Move the hit box to the other copy with `updateElementGeometry()`, no redraw | works, and both pictures stay | Live check |
| Tap the same button in the left, right and left eye's picture | the lamp switched each time | Script with touch taps |
| Centre of every control in all seven scenes, in all three modes | 39 of 39 answered with the right control | Script with `elementFromPoint()` |
| Press through an empty part of a nearer layer | works with `pointer-events: none` on the layer and `auto` on the controls | Live check |
| Red and cyan mix (multiply, copy, lighter) | left eye only 255,0,0; both 255,255,255; right eye only 0,255,255 | Live check |

## For the index

- An element drawn twice in one frame has its hit box at the last draw. `updateElementGeometry()` can move it to the other copy from a `pointerdown` listener, before the press is resolved, without a new draw.
- `canvasTransform` was in CSS pixels on this 2D canvas at device scale 2. Passing buffer pixels put each hit box at twice its distance from the corner. `geometryUnit()` in `lib/surface.js` measures it. Fixtures with one buffer pixel per CSS pixel can't find this mistake.

## Not verified

- Depth through a cardboard viewer, crossed eyes or real red and cyan glasses.
- Full screen with the landscape lock, frame rate and the sound of the lever on the phone.

## Open ideas

- Use the phone's tilt to move the eye in Rock mode.
- Let someone make their own reel by picking a depth for each element of a card.
