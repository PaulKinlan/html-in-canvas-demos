# CSS easings as a marble run (`/ease-track/`)

Added 2026-12-25. The curve of a CSS easing, sampled from the browser and built by a shader as a wooden track with a marble on it.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a page get the curve of any easing? | Yes. `linear`, `ease`, `steps()`, `linear()` and overshooting curves all came back from `getComputedTiming().progress`. `ease` was within 0.002 of the sum by hand |
| Can the marble and an element keep together? | Yes, with the same start time and easing |
| Do the handles work? | Yes, by dragging one with a mouse. They take arrow keys as well |
| How fast is it? | 11 frames a second at scale 3 with the marble going, and 4 while the track's rebuilt on each frame |
| Does the page rest? | Yes, about 5 seconds after Go |

## Facts for the index

- Setting `textContent` to the text it already has raises `paint` on the drawable parent, so a frame that writes text without checking never stops.
- `new Animation(new KeyframeEffect(null, null, timing))` is a clock with any easing and no element.

## Not verified

- Speed on a phone. The page sends `ease-track-perf` after 2.5 seconds.
- The sound of the bell, and dragging a handle by finger.

## Open ideas

- Two marbles on two easings, side by side.
