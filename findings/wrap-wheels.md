# Time wheels that wrap round (`/wrap-wheels/`)

Measured in Chromium 159.0.8154.112 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard through Playwright) on 2026-12-25. Not yet run on Paul's phone.

The page comes from the weekly form controls research (`docs/form-controls-research.md`, "Ideas this points at, not built yet": wheels that wrap round, 59 back to 00, as iOS does). It was built by the twice-weekly build run. `/input-types/control-wheels.html` has wheels that stop at their ends.

| Question | Result | Notes |
|---|---|---|
| Does the source rectangle form of `drawElementImage()` draw one row of a tall list into a squashed box? | yes | Live check: the third of three rows, drawn at half height, reads blue from a plain copy. |
| Can nine rows of the same list be drawn in one paint, each at its own height? | yes | The demo draws each drum this way every frame. |
| Does a spin button drawn with `globalAlpha = 0` over the drum take the press? | yes | Live check. |
| Keys | step and wrap | Eight up-arrow presses on the hours drum from 07 ended on 23. Home, End, Page Up and Page Down wrap too. |
| A flick | coasts and settles | From 30 a flick settled on 41. The time input read 07:41. |
| Form | submits the time input | Set alarm reported `time=23:41`. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus 0, 3.8 MB in canvases, no reads, no WebGL. |
| `drawElementImage()` sizes at device scale 2.625 | right | `node tools/draw-size/audit.mjs /wrap-wheels/`. |

## Things that bit

- Each source-rectangle draw moves the list's hit box to that piece, so after a paint the list's hit box is the last row drawn. The list is `inert` and the spin button over it takes the input.
- The minutes don't carry into the hours when they wrap. That matches the iPhone wheels, and the page says so.

## Not verified

- Flicking with a finger on a phone, and the paint rate there.
- What a screen reader says for the two spin buttons.

## For the index

- The source rectangle form of `drawElementImage()` can draw one element as many squashed pieces in one paint; taking the pieces modulo a list's length makes an endless drum with no copy of the list (Chromium 159).
