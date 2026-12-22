# A flock that lands as a page (`/murmuration/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can text be selected and edited while its ink is in the air? | yes | The element's hit box stays at 1:1. Real mouse and touch input: select, type, drag the slider, press the button. |
| Can the GPU give each particle a place on the ink with no readback? | yes | Mipmaps of the ink, 512 by 512, and nine choices of a quarter for each bird. |
| Can an edit leave the other birds alone? | yes | A bird keeps its place while there is ink under it. The rest are sent to ink that is new. |
| Does a selection turn into ink? | no | It is painted into the element's picture in a light colour, and only dark pixels count as ink. |

## Things that bit

- A dark caret blinks, and each blink is a paint event and a new place to land. A light one costs the paint event but moves no birds.

## Not verified

- Speed on the phone: `murmuration-perf` report after 2.5 seconds of flying. 40,960 points are drawn twice for each frame, and moved up to 15 times a frame when frames are slow.

## For the index

- Mipmaps of an element's picture let a shader place particles evenly on its ink without `readPixels()` (Chromium 157).

## Open ideas

- Let a second page be the place they land, so that a link sends the flock from one page to the next.
