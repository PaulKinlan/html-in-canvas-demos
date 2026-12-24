# A toy train round your words (`/toy-train/`)

Added 2026-12-24. Live text is a snowy town at night with a railway round it.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can something follow the outline of live text? | Yes. The track is the edge of everything within 27 px of the ink, found on the CPU from one readback for each edit and smoothed. It joins up (live check) |
| Does each line of text get its own track? | It did at first. Gaps of up to 46 px are now filled in before the edge is found, so there's one track round them all |
| What happens to the train when the text changes? | It carries on from the nearest place on the new track |
| What if the words are too long? | The type gets smaller, down to 46 px, and the houses get lower. Past that the page says that the end is hidden |
| How fast is it? | 6.7 frames a second in the test browser at scale 3. The town is drawn again for about a second after an edit, and that was slow until the trees went into a height map of their own. 47 paints a second on Chrome 161, Android, at 1248 px wide, 2026-12-24 |
| Does it stop? | Yes, 60 s after the last input. 0 frames drawn at rest |

## Facts for the index

- A picture that holds how high up each place is lets a moving thing go behind it with one comparison.

## Not verified

- How smooth it is while typing on a phone, when the town is drawn again.

## Open ideas

- A station that it stops at.
- Points and a second train.
