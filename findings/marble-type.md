# Marbles that roll down your words (`/marble-type/`)

Added 2026-12-24. Live text is wooden shapes in a box, and 90 glass marbles run over them.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can live text be solid? | Yes. A map of the distance to the ink, 2 px for each cell, is read back once for each edit, and each marble looks up the cell it's on |
| Do they go through? | Not in the live check: 60 marbles, dropped on a bar 14 px thick, 0 through after eight seconds |
| Do they stop? | Yes. 60 marbles piled up and stood still inside eight seconds, with no overlap over 0.1 px. A marble that's leaning on something and going slower than 7 px a second is left where it is |
| Can a line of words block them? | Yes, if it goes right across. They sit on top until you tilt the box |
| What if the words are too long? | The type gets smaller, down to 58 px, and past that the page says that the end is hidden |
| How fast is it on a phone? | 62 paints a second in Chrome 161 on Android, 1,248 px wide, reported by the page on 2026-12-24 |
| How fast is it? | 17 frames a second in the test browser at scale 3 |
| Does the page rest? | Yes, half a second after they stop. 0 frames drawn at rest |
| With reduced motion? | They're shown where they end up |

## Facts for the index

- A distance map with the way out in it is all that a simple physics step needs to collide with text.

## Not verified


## Open ideas

- Tilt from the phone's own sensor.
- The click of glass on glass.
