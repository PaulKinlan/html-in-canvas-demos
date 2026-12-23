# A neon sign in the rain (`/neon-rain/`)

Added 2026-12-23. A live heading is a pair of glass tubes over a wet street.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can live text be the tubes of a neon sign? | Yes. A thin font's strokes are the pink tube, and every place 13 px from the ink is the blue one. Smaller type has the blue tube closer in |
| Does the glow have to be blurred in every frame? | No. It's blurred once for each edit, with the two colours in two channels. Switching on and off multiplies them |
| Can it show in moving water? | Yes. The road looks up at the wall through a wave grid that the rain and a finger both push on |
| What if the words are too long? | The type gets smaller, down to 44 px, and past that the page says that the end is hidden |
| How much did drawing it at fewer pixels help? | At scale 3 the test browser went from 1.8 to 4.3 frames a second, with the scene at 1.9 pixels per CSS pixel and the light worked out once a frame at half size. I made both changes together, so I can't say how much each one did |
| Does it stop? | Yes, 40 s after the last input. 0 frames drawn at rest |

## Facts for the index

- One texture read for the light, made once a frame at half size, takes the place of blurring or adding up lights for each pixel.

## Not verified

- Speed on a phone. On a device with Chrome 159 it drew 59 to 60 paints a second at 960 px wide, 2026-12-23. The page sends `neon-rain-perf` after 2.5 seconds.

## Open ideas

- A sign with more than one colour, from the colours of the text itself.
- People walking past with umbrellas.
