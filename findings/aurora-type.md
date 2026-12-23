# Northern lights that you can type (`/aurora-type/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. It drew 29 paints a second on my phone (Chrome 161, Android, 2026-12-23). It's been changed since: the last row but one has the next number, and the newest version hasn't been measured there.

| Question | Result | Notes |
|---|---|---|
| Can a page's ink send rays of light up a whole screen, every frame? | yes | Eight passes, each adding a copy from twice as far below as the last. They cover 255 px. The live check compares the sum with the slow way. |
| Can the rays fold? | yes | Each pass also reads from a little to one side, by an amount that changes over the sky. |
| Can one texture hold three lengths of ray? | yes | Red, green and blue fade over 16, 46 and 120 px, and are painted green, blue-green and crimson afterwards. |
| Does it need a simulation? | no | The only things kept between frames are the clock, the wind, the push of a finger and the storm. |
| Does it stop drawing? | yes | 45 seconds after the last input. With reduced motion it's a still picture. |
| Is the shader's random number the same on every GPU? | no, and I fixed it | On my phone, lines ran across the sky and moved down it, and the mountains had steps. The common one-line hash, `fract(p * vec2(123.34, 456.21))`, magnifies rounding: in plain script, one fused multiply changes 8,816 of 9,600 answers by more than 2%. Neighbouring cells of the noise then disagree about the corner they share. Changing the product by 2 parts in 10 million for one row of corners gave the same picture in the test browser. The hash now works in whole numbers. |
| Is fewer pixels enough to make it fast? | no | Shading the moving sky at 1.8 pixels per CSS pixel left it at 25 paints a second on my phone (29 before). So the pixels weren't the main cost. |
| Is less work for each pixel enough? | about 1.9 times faster in software | The mountains don't move, so they're drawn once. The lean of the rays is worked out once a frame at a sixth of the size, not in each of the eight passes. The lake reads the finished sky three times, where it used to work it out three times. At 412 px and a device scale of 3 the test browser went from 1.9 to 3.6 frames a second. |

## Not verified

- The speed of the newest version on the phone, and whether the edges in the sky are gone there.

## For the index

- A long smear of an element's picture costs one pass for each doubling of its length (Chromium 157).
- A `fract()` hash in a shader can give one corner two values on a phone. Hash the bits of the number instead (Chrome 161, Android).

## Open ideas

- Drive the storm with the real Kp index.
- Curtains seen from underneath.
