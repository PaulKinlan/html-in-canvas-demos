# Words made of jelly (`/jelly-type/`)

Added 2026-12-23. Live text is a soft body on a checked cloth that you can pull about and see through.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can live text be a soft body? | Yes. There's a point on springs every 6 px where there's ink, stepped 240 times a second in plain script, and the picture is drawn through where the points are now |
| Can it wobble while you type? | Yes. The points that still have ink over them after an edit keep their place and speed, and new ones drop in |
| Do letters move separately? | Yes, when there's a gap of at least one square of the grid between them (live check). Very close letters are joined |
| What went wrong? | A quick pull made ripples that looked like crumpled foil. A force against neighbours going at different speeds took them out. A very long pull folded the grid over itself, so the pull is limited to 84 px |
| What if the words are too long? | The type gets smaller, down to 54 px, and past that the page says that the end is hidden |
| How fast is it? | 15.2 frames a second in the test browser at scale 3. 68 paints a second on Chrome 161, Android, at 1248 px wide, 2026-12-24 |
| Does it stop? | Yes, when it has stopped wobbling, 22 s after the last input. 0 frames drawn at rest |

## Facts for the index

- Drawing how far each square has moved, and not the picture itself, lets every later pass look back into the undistorted page.

## Not verified

- If two-finger pulls would feel right. Only one finger works.

## Open ideas

- Tilt the phone to slide the jelly.
- Fruit inside it.
