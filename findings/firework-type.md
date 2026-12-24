# Fireworks that spell words (`/firework-type/`)

Added 2026-12-23. Each letter of a live heading goes up as a rocket and bursts into its own shape, over a city and a river.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can live text be the shape a firework bursts into? | Yes. One readback for each edit gives the separate letters and their outlines, and about 6 in 10 sparks go on the outline |
| Does it need a particle simulation? | No. A spark's place comes from the time since its burst, in the vertex shader |
| Do letters that are already up stay up while typing? | Yes. The letter in each position keeps its time, and only new ones launch |
| Can it be done without flashes? | The sky never lights up as a whole. The letters go up 0.36 s apart and the glow stays round each burst |
| What if the words are too long? | The type gets smaller, down to 50 px, and past that the page says that the end is hidden. The most letters that go up is 48 |
| How fast is it? | 10.5 frames a second in the test browser at scale 3 |
| Does it stop? | Yes, 45 s after the last input and only while the words are up. 0 frames drawn at rest |

## Facts for the index

- Shrinking a picture of sparks by 9 needs many reads for each pixel, or it leaves stripes in the glow.

## Not verified

- Speed on a phone. The page sends `firework-type-perf` after 2.5 seconds.
- If the bursts are gentle enough for people who are sensitive to flashing.

## Open ideas

- Bangs, with the delay that sound has.
- A countdown to midnight.
