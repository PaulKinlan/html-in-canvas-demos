# Words that grow in a meadow (`/meadow-page/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. It drew 56 paints a second on my phone (Chrome 161, Android, 2026-12-23).

| Question | Result | Notes |
|---|---|---|
| Can a page's ink decide what each of 24,000 blades of grass does? | yes | The vertex shader reads the page's texture at the blade's root. No readback, and no list of blades in script. |
| Can the change be gradual? | yes | One texel for each blade says how much of a flower it is. Each blade grows and withers at its own speed. |
| Does it need a depth buffer? | no | Instances are numbered in rows from back to front and drawn in that order. |
| Does it stop drawing? | yes | 35 seconds after the last input, or at once with reduced motion. |

## Not verified

- Touch on the phone, beyond opening the page. Each frame has 168,000 grass vertices and 96,000 flower vertices, most of them thrown away.

## For the index

- A vertex shader can read an element's picture, so instances can place and change themselves from a page (Chromium 157).

## Open ideas

- Bees that go to the longest word.
- A mower.
