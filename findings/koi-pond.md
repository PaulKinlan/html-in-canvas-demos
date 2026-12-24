# Stepping stones in a koi pond (`/koi-pond/`)

Added 2026-12-24. Live text is stones in a pond, with fish that swim round them and waves that bounce off them.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can animals find their way round live text? | Yes. One readback for each edit gives a map with a square for every 6 px, which says how far the ink is and which way is out. Sometimes a fish still cuts a corner and goes under the edge of a stone |
| Do the waves know about the letters? | Yes. A stone counts as water at the same height as here, so a wave comes back from it |
| What happens when the text changes? | Stones ease up or down, the water gets a push where they do, and any lily pad that no longer fits moves |
| What if the words are too long? | The type gets smaller, down to 50 px, and past that the page says that the end is hidden |
| How fast is it? | 5.8 frames a second in the test browser at scale 3. It was 2.3 when every pixel looked at every lily pad and every bit of food. Now each of those is a square of its own, and the clouds and the net of light are small pictures. 60 paints a second on a Chrome 159 device, at 960 px wide, 2026-12-24 |
| Does it stop? | Yes, 50 s after the last input. 0 frames drawn at rest |

## Facts for the index

- The page's own controls are in the same picture as the words, so they become stones as well.

## Not verified

- Speed on a phone. The page sends `koi-pond-perf` after 2.5 seconds.

## Open ideas

- Frogs on the lily pads.
- Rain.
