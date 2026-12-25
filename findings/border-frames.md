# Border styles in wood, leather and lamps (`/border-frames/`)

Added 2026-12-25. Eight CSS `border-style` values, each drawn by a shader as a frame in the material that its name suggests.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a shader take its settings from a border? | Yes. Width, style, colour and radius all come from the computed style |
| Does a CSS transition carry over? | Yes. Halfway through an animation from 10 to 30 px the page reads 20 px |
| How fast is it? | 11 frames a second at scale 3 while the width changes |
| Does the page rest? | Yes. With lamps it runs for 25 seconds after the last change, and then they stop chasing |

## Facts for the index

- A computed `border-width` follows a running transition on each frame, so CSS timing can drive a shader.

## Not verified

- Speed on a phone. The page sends `border-frames-perf` after 2.5 seconds.

## Open ideas

- `border-image` as a carved pattern.
- `outline` as a rope round the frame.
