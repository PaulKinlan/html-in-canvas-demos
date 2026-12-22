# One stone with three pages for shadows (`/three-shadows/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can three element pictures define one solid with no model? | yes | A point is stone where the least of three texture lookups is over a half. |
| Do the three shadows agree with the three pages? | yes, for white cut out | Found by a 64 step walk through the solid for each point of a wall. |
| Do they agree when only the letters are kept? | no | All three pages need ink at the same depth. The gaps are shown. |
| Can most of the block be removed? | yes | Slanted plates still block every line along an axis. At 58% the words are whole and one small leak shows by the end of a slider's track. At 20% light gets through beside some letters. |
| Do three perspective hit boxes take input in one canvas? | yes | Real touch and mouse: walk to a wall by tapping it, replace a word, tap one slider, drag the other, tick a checkbox. |

## Things that bit

- The shadows of a solid cube were right but dull: the words can be read on the cube's faces. The plates hide them.
- A focused `contenteditable` repaints with its caret, so the stone is carved again at each blink.
- `updateElementGeometry()` with an attribute toggle makes the next `paint` event name the element, as an edit would. Placing the pages on every frame meant uploading all three pictures on every frame. The walls don't turn, so they're placed only when the camera has stopped.

## Not verified

- Speed on the phone: `three-shadows-perf` report after 2.5 seconds of movement.

## For the index

- Three elements with their own 4 by 4 matrices, one for each wall of a room, all take taps, typing and drags in one WebGL canvas (Chromium 157).

## Open ideas

- Cut the stone for real: the three pictures and the plates are enough to write an STL file to print.
