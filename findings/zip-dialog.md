# A dialog behind a zip (`/zip-dialog/`)

Added 2026-12-25. A denim page and a non-modal `<dialog>` in one canvas, with a vertical range input as the zip.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can opening the page be what opens the dialog? | Yes. Any gap calls `show()`, and the dialog stays `inert` until the pull is 86% of the way down |
| Does the dialog fit the gap? | Yes, at 320, 360, 390 and 412 px, in a live check |
| Does the right thing get the press? | With the zip down, nine points down the middle of the dialog all hit the dialog. A tap on a button shut it and gave its value |
| Does Esc shut it? | Yes, with `closedby="closerequest"`, and focus went back to the zip |
| Does the page still scroll? | Yes, from a swipe beside the zip |
| How fast is it on a phone? | 73 paints a second in Chrome 161 on Android, 1,248 px wide, reported by the page on 2026-12-25 |
| How fast is it? | About 18 frames a second at scale 3 |
| Does the page rest? | Yes. 0 frames drawn at rest |
| With reduced motion? | The zip's either up or down, with nothing in between |

## Facts for the index

- `pointer-events: none` on a range input and `auto` on its thumb leaves only the thumb pressable.
- A dialog can be open and inert, which suits one that's partly covered.

## Not verified

- The sound and the vibration.
- The Android back gesture, which should shut the dialog in the same way as Esc.

## Open ideas

- Pockets with their own zips and popovers in them.
