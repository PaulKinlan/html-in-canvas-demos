# A slide projector that runs on scroll snap (`/slide-snap/`)

Added 2026-12-25. A snapping scroller changes the slides in a projector. The picture, the beam and the glow on the wallpaper all come from the slide's own HTML.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Does scroll snap work in a drawable scroller? | Yes. It stopped on all five slides |
| Do the snap events arrive? | Yes, both of them |
| Can the heart be pressed? | Yes, by tap |
| How fast is it? | 7 frames a second at scale 3 while scrolling |
| Does the page rest? | The dust in the beam drifts for a while after you've stopped, and the page rested 26 seconds after a slide change |

## Facts for the index

- `scrollsnapchanging` and `scrollsnapchange` fire on a scroller inside a drawable element.
- A sticky box in a horizontal scroller needs a containing block as wide as the scroll range.

## Not verified

- Speed on a phone. The page sends `slide-snap-perf` after 2.5 seconds.
- The sound, and how a flick feels.

## Open ideas

- Drop in a picture of your own as a slide.
