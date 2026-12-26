# A form that adds up in knots (`/quipu-sum/`)

Added 2026-12-25. Five number inputs and an output, drawn as the knotted cords of an Inca quipu.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Does the total keep up? | Yes. 253, 615, 902, 999 and 1 made 2770 |
| Do ten knots carry over? | Yes. Adding 10 to 290 gives three knots in the hundreds and none below |
| Does a plain reset tie them back? | Yes, back to 1969, once the page waited for a timer |
| Does the page rest? | Yes, 0 frames in 0.7 seconds after the cords settled |
| How fast is it? | About 18 frames a second while they swing, and 21 at 320 px wide |

## Facts for the index

- After a click on a reset button, a microtask queued in the `reset` listener runs before the fields change. `setTimeout()` runs after.

## Not verified

- Speed on a phone. The page sends `quipu-sum-perf`.
- Brushing the cords with a finger. I only tried it with a mouse.

## Open ideas

- Cords tied to other cords, which is how a real quipu held its details.
