# A button buried in sand (`/sand-button/`)

Measured in Chromium 159.0.8154.112 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse drags through Playwright) on 2026-12-25. Not yet run on Paul's phone.

The page comes from the weekly search for interface work (`docs/ui-watch/2026-12-21.md`, "Dune Summon Button II" by Jhey Tompkins, and the `/elsewhere/` entry `dune-summon-button-ii`). It was built by the twice-weekly build run that turns those finds into pages. The page links to the original. The sand model, the tray and the copy are mine.

| Question | Result | Notes |
|---|---|---|
| Does sand painted over a drawn button stop a press on it? | no | Live check. A drawn element takes input wherever it was last drawn, whatever is painted on top. |
| Does an inert drawn button let a press through to the element drawn under it? | yes | Live check. The bed is drawn first with `globalAlpha = 0` (a hit box, no pixels), the inert button over it. |
| Does `inert` change the button's picture? | no | Live check, read once from a plain `drawImage()` copy. |
| Does a brush stroke keep all the sand? | yes | Live check on an 80 by 60 bed: 40 brushes and 10 settles, totals equal to 4 decimal places. |
| How long does brushing the button clear take? | 16 strokes, about 3.5 s | Mouse strokes across the button. 57% of the lettering clear, then `inert` came off and a click summoned it. |
| Can it be buried again by brushing? | yes | Four more strokes along lower rows pushed sand back, the lettering fell to 28% clear and the button went inert again. |
| Paint rate while brushing | 60 a second | Longest gap 18 ms, 164 by 174 cells, at 412 px wide. |
| Turning `inert` on and off from the paint handler | no shift, no focus move | `npm run check:jank`: cls 0, scroll 0, focus 0, 5.1 MB in canvases, no reads, no WebGL. |
| `drawElementImage()` sizes at device scale 2.625 | right | `node tools/draw-size/audit.mjs /sand-button/`. |

## Things that bit

- The first brush was too weak. Sand piled in the ring ahead of the brush slid straight back into the trench under the angle of repose, and 30 strokes cleared 17%. A bigger disc (12 cells for a mouse, 15 for a finger) that takes 60% of the sand at its centre clears it in about 16 strokes.
- A brush stroke on its own is about 200 ms, too short to say anything about the paint rate. The page adds strokes up and reports after 3 seconds of brushing.
- A screenshot of an element scrolls the page, so pointer positions taken before it miss the button.

## Not verified

- Brushing with a finger on a phone, and the paint rate there. The line under the demo and the `sand-button` report give the numbers.
- Whether the frame is wide enough to scroll past the tray comfortably with a thumb at 412 px.

## Open ideas

- Let the button take a press only through the hole you brushed (a hit box that follows the clear patch), not once a share of it is clear.
- Hold to repeat, as the original does.

## For the index

- Paint over a drawn element doesn't block input to it. `inert` does, without changing its picture, and the press goes to the element drawn under it (Chromium 159, live checks).
