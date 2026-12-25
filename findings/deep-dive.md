# A page you scroll to the bottom of the sea (`/deep-dive/`)

Added 2026-12-25. A scroller inside a canvas. A CSS scroll timeline animates a registered `--metres`, and the shader reads it.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a scroll timeline drive a shader? | Yes. `getComputedStyle()` in the `paint` handler gives the animated value, and it was right at all nine stops |
| Can CSS show the number by itself? | Yes, with `counter-reset` set to the property and `content: counter()` |
| Can the words be lit by the scene? | Yes. They're sampled from the page's texture and dimmed by the daylight and lamp at each pixel, never below 58% |
| How fast is it? | 12 to 15 frames a second at scale 3 |
| Does the page rest? | Yes, 26 seconds after the last touch or scroll. 0 frames drawn after that |
| With reduced motion? | The water, animals and bell keep still, and scrolling still moves the scene |

## Facts for the index

- `animation-timeline: scroll(self)` works on a drawable scroller in a canvas.
- A sticky element's `top` is measured from inside the scroller's padding.

## Not verified

- Speed on a phone. The page sends `deep-dive-perf` after 2.5 seconds.
- How a flick feels on a phone, and moving from the end of the water to the page.

## Open ideas

- Sound that gets duller as you go down.
