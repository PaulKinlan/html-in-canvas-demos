# Words in a raked garden (`/zen-garden/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a form's picture give the distance to its nearest ink, on the GPU? | yes | Jump flooding at 1.5 cells for each CSS pixel, only after a `paint` event that names the form. |
| Is jump flooding exact? | yes, on the grid in the live check | It can miss in rare cases. All 4,096 cells of the check were right. |
| Can one map make the rings, the stones and the moss? | yes | Rings are lines of equal distance outside the ink. The stones' domes use the distance inside it. |
| When does it rake again after an edit? | after 350 ms without a key | A choice, so that the sweep doesn't start again with every key. Raking on each key wasn't tried. |
| Does it stop drawing? | yes | No frames while nothing moves. |

## Found in the review of 2026-12-23

- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- Speed on the phone: `zen-garden-perf` report after 2.5 seconds of movement.

## For the index

- `public/lib/ink-distance.js` turns an element's texture into a distance map with jump flooding, for pages that need to know how far a point is from the ink (Chromium 157).

## Open ideas

- The sound of the rake.
- Rake with two fingers for a wider pattern.
