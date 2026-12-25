# Words in foil balloons (`/foil-balloons/`)

Added 2026-12-24. Each letter of a live heading is its own balloon.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can each letter move by itself? | Yes. All the letters are inflated in one picture, and each one's box is drawn where that balloon is |
| Do the boxes work as they are? | No. A `Range` box round a letter can overlap the next one, as in "Ya", and the line below. So the ink is read back once for each edit, and each separate shape goes to the letter whose box has the most of it (live check) |
| What about letters that join up? | They'd count as one shape and move together. Not tried with a joined-up script |
| What happens when you type? | A letter that was there before floats to its new place, and a new one comes up from the floor |
| Do they come back when you let go? | Yes. Pulled 171 px out, everything was within 0.1 px of home ten seconds later (live check) |
| What if the words are too long? | The type gets smaller, down to 62 px, and past that the page says that the end is hidden |
| How fast is it on a phone? | 63 paints a second in Chrome 161 on Android, 1,248 px wide, reported by the page on 2026-12-24 |
| How fast is it? | 16 frames a second in the test browser at scale 3 |
| Does it stop? | Yes, 30 to 40 s after the last input. 0 frames drawn at rest |
| With reduced motion? | They stay where they are, and "Let them all go" does nothing |

## Facts for the index

- To make creases that run in from an edge, look noise up at the closest place on the edge.

## Not verified

- Pulling two balloons with two fingers. Only one works.

## Open ideas

- Pop one with a pin.
