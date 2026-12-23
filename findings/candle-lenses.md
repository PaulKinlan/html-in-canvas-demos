# Thousands of lenses and one candle (`/candle-lenses/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a page be shown by turning lenses towards one light? | yes | After Daniel Rozin's One Candle Mirror. One texel for each lens holds its turn, its speed and its target. |
| What does each lens cost? | nothing much | One pass over the canvas for all of them. A pixel finds its lens in a hexagonal grid and evaluates the flame once. |
| Can it show small text? | no | Lenses are 8.6 px apart. White boxes in the form are drawn as brass plates with their text as it is. |
| Does the glow need care? | yes | Blurring straight from the full-size picture made stripes, because the lenses beat with the smaller grid. Averaging 16 samples for each small pixel first fixed it. |
| Does it stop drawing? | yes | 25 seconds after the last input, or at once with reduced motion. |

## Not verified

- Speed on the phone: `candle-lenses-perf` report after 2.5 seconds.

## Open ideas

- Two candles of different colours.
- Blow it out with the microphone.
- Show the camera, as the artwork does.
