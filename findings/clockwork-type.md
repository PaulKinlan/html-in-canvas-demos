# Words cut in the front of a clock (`/clockwork-type/`)

Added 2026-12-24. Live text cuts windows in an enamel front, and one train of gears turns behind them.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Do the gears really mesh? | Yes. In a train made for a 300 by 300 px space, the worst pair is less than a thousandth of a tooth's height out where they meet, and no two others touch (live check) |
| How many are there? | 224 in the front train and 71 in the one behind, at 412 px wide |
| What happens when you type? | The edges of the windows ease from the old letters to the new ones. The gears don't change |
| Can you turn it by hand? | Yes. A finger pushes the rim of the gear it's on, and the rest follow. The page doesn't scroll |
| What if the words are too long? | The type gets smaller, down to 52 px, and past that the page says that the end is hidden |
| How fast is it? | 5.7 frames a second in the test browser at scale 3. Timed pass by pass, the drawing was about 40% of that; I didn't find out what the rest was |
| Does it stop? | Yes, 50 s after the last input. 0 frames drawn at rest |

## Facts for the index

- For a moving thing behind a window, stop early in its fragment shader wherever the window isn't.

## Not verified

- Speed on a phone. The page sends `clockwork-type-perf` after 2.5 seconds.

## Open ideas

- Hands that tell the real time.
- A ticking sound.
