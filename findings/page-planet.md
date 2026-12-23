# An article round a small planet (`/page-planet/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Does scrolling a drawable element raise `paint` with its name? | yes | `overflow: auto`, no scroll listener needed for the picture. The page has one that asks for a frame anyway. |
| Can the picture and the land move together? | yes | `scrollTop` is read in the same `paint` handler that uploads the picture. |
| Does a wheel or a finger scroll it, with a hit box from `updateElementGeometry()`? | it depends on the matrix | See the next table. |
| Do links, a checkbox, a button and text selection work on the curve? | yes | The hit box is a flat sheet touching the planet at the press, set in a capturing `pointerdown` listener. |

The same page and the same input, with three matrices for the hit box. `elementFromPoint()` was right with all of them. The finger moved 120 px, in three places.

| Matrix | Wheel | Finger |
|---|---|---|
| 4 by 4 with depth (row 3 and column 3 filled in) | scrolls the page behind | scrolls the page behind |
| 4 by 4 with perspective and no depth | scrolls the article | scrolls it by 0, 1,452 and 394 px |
| 2D: slant, stretch and move | scrolls the article | scrolls it by 221, 105 and 88 px, further where the text is drawn smaller |

A mild perspective (0.0004) on a plain 2D canvas scrolled by the right amount, so the size of the error depends on the matrix. The cause is not known.

## Not verified

- Speed on the phone: `page-planet-perf` report after 2.5 seconds of drawing.
- Momentum after a flick on a real touch screen.

## For the index

- Give a scrolling drawable element a 2D matrix in `updateElementGeometry()`. Depth in the matrix sends wheel and touch scrolling to the page behind, and strong perspective scales a touch scroll wrongly, while hit testing stays right (Chromium 157).

## Open ideas

- A planet for each article on a site, with links that fly between them.
