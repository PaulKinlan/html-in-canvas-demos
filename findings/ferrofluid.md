# Words that stand up in spikes (`/ferrofluid/`)

Added 2026-12-23. A live heading is a pool of magnetic liquid that a magnet pulls into spikes.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can live text be a liquid that runs into the next word? | Yes. The old distance map of the ink eases into the new one, and the pool's height comes from the distance |
| Do the spikes read from straight above? | No. That was the first version, and it looked like a texture. Looking from one side, with each pixel following its line of sight through the height map, they stand up |
| Can a finger pull the fluid about? | Yes, in any direction, on the words too. The page scrolls from the controls, or from the words while you're typing in them |
| What if the words are too long? | The type gets smaller, down to 48 px, the spikes get closer together, and past that the page says that the end is hidden |
| How much did drawing it at fewer pixels help? | At scale 3 the test browser went from 3.3 to 6.2 frames a second, with the scene at 1.9 pixels per CSS pixel and the height map at 1.4 where it was 1.8 |
| Does it stop? | Yes, 25 s after the last input. 0 frames drawn at rest |

## Facts for the index

- A height map made from an element's ink can be looked at from the side with 22 steps and 5 halvings for each pixel.

## Not verified

- Speed on a phone. On a device with Chrome 159 it drew 59 to 60 paints a second at 960 px wide, 2026-12-23. The page sends `ferrofluid-perf` after 2.5 seconds.

## Open ideas

- Music for the magnet.
- Two magnets that push each other's fluid away.
