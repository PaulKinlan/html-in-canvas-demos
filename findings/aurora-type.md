# Northern lights that you can type (`/aurora-type/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a page's ink send rays of light up a whole screen, every frame? | yes | Eight passes, each adding a copy from twice as far below as the last. They cover 255 px. The live check compares the sum with the slow way. |
| Can the rays fold? | yes | Each pass also reads from a little to one side, by an amount that changes over the sky. |
| Can one texture hold three lengths of ray? | yes | Red, green and blue fade over 16, 46 and 120 px, and are painted green, blue-green and crimson afterwards. |
| Does it need a simulation? | no | The only things kept between frames are the clock, the wind, the push of a finger and the storm. |
| Does it stop drawing? | yes | 45 seconds after the last input. With reduced motion it's a still picture. |

## Not verified

- Speed on the phone: `aurora-type-perf` report after 2.5 seconds.

## For the index

- A long smear of an element's picture costs one pass for each doubling of its length (Chromium 157).

## Open ideas

- Drive the storm with the real Kp index.
- Curtains seen from underneath.
