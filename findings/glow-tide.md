# Words in glowing water (`/glow-tide/`)

Added 2026-12-24. Live text is a patch of plankton in a flowing sea, and it glows where the water is stirred.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can the words drift and still be read? | Yes. The flow carries the plankton off, and they grow back where the ink is at a rate of 1.5 a second. The first version had waves that only pushed, and the words were washed away. Now each wave pushes and then pulls |
| What sets the glow off? | The difference in the water's speed from one place to the next, as with the real ones |
| Can a finger and fish stir it? | Yes. Each one is a line in the flow, for the distance it went since the last frame |
| What if the words are too long? | The type gets smaller, down to 50 px, and past that the page says that the end is hidden |
| How fast is it? | 6.2 frames a second in the test browser at scale 3, with up to three steps of the water in each frame. 48 paints a second on Chrome 161, Android, at 1248 px wide, 2026-12-24 |
| Does it stop? | Yes, 45 s after the last input. 0 frames drawn at rest |

## Facts for the index

- Text in a fluid stays readable if it's a place where the dye grows back, and not dye that was put in once.

## Not verified

- If the glow of a big wave is gentle enough for people who are sensitive to flashing.

## Open ideas

- A shore, with the glow in the breakers.
- A boat with a wake.
