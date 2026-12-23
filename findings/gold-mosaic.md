# A form laid in gold (`/gold-mosaic/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can mosaic tiles place themselves on the GPU, with no readback? | yes | Tiles are points in a 64 by 64 texture. Jump flooding finds each tile's area, a point for every texel votes for its tile with additive blending, and each tile moves to the average. |
| Do the rows follow the letters? | yes | The area is measured with a square distance, turned to face the nearest ink (Hausner, SIGGRAPH 2001). |
| Do letters keep their edges? | yes | Texels within 0.9 px of an edge don't vote, so tiles back away from it. |
| Can the tiles spell small text? | no | Tiles are about 8 px. Pale grey boxes in the form are drawn as whole slabs of marble, with their text as it is. |
| Does an edit rebuild everything? | no | Tiles start from where they were. After changing "Pure gold" to "Real ruby", tiles in the top half moved 0.5 px at the median and 1.9 px at the 90th percentile. In the bottom half it was 0.0 and 0.5 px. |
| Does it stop drawing? | yes | 20 seconds after the last input, or at once with reduced motion. |

## Found in the review of 2026-12-23

- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- Speed on the phone: `gold-mosaic-perf` report after 2.5 seconds. The settling rounds are the heavy part (26 a second for under two seconds).

## For the index

- An element's picture can choose the material of each part of a scene: clear is gold, a colour is glass, pale grey is marble (Chromium 157).

## Open ideas

- Bigger tiles in the background than in the letters.
- Drop a photo on it.
