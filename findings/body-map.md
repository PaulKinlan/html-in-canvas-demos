# Where does it hurt (`/body-map/`)

Measured in Chromium 159.0.8154.112 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, touch taps, mouse and keyboard through Playwright) on 2026-12-29. Not yet run on Paul's phone.

The page comes from the weekly form controls research (`docs/form-controls-research.md`, "Ideas this points at, not built yet": a body-part picker for a clinic form, an image map over radios). It was built by the twice-weekly build run.

| Question | Result | Notes |
|---|---|---|
| Does a label drawn at `globalAlpha = 0` over painted shapes take the press? | yes | Live check. |
| Two overlapping label boxes | the one drawn last wins | Live check, and in the demo a click where the right hand's box overlaps the arm chose the hand. |
| Touch taps on four parts | each chose its part | Left knee, right hand, head, stomach. |
| Arrow keys in the radio group | move the choice | Two right arrows moved it from the right hand to the right knee. |
| `required` on one radio of the group | blocks submit until one is chosen | Live check on a separate form, and the demo. |
| The browser's own handling of the invalid radio | scrolls the page | It focused the first radio and scrolled to its place in the canvas's layout (the page moved about 270 px). Fixed by cancelling `invalid` and focusing with `preventScroll`. Same as `/escape-room/` found for an invalid field. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus 0, 5.4 MB in canvases, no reads, no WebGL. |
| `drawElementImage()` sizes at device scale 2.625 | right | `node tools/draw-size/audit.mjs /body-map/`. |

## Things that bit

- `Path2D.arc()` and `ellipse()` after an earlier shape join it with a line unless there's a `moveTo()` first, which drew a white wedge across the figure.
- Stroking a path made of overlapping shapes outlines every shape. Stroking first and filling over it leaves only the outline.
- Every radio in the group fires `invalid`, so focusing in the handler focused the last one. The page focuses the first.

## Not verified

- Taps with a finger on a phone, and what a screen reader says for the parts and the group.

## For the index

- Labels drawn at `globalAlpha = 0` over canvas drawing make an image map of native radio buttons that keeps arrow keys and `required` (Chromium 159). The browser's own focus on an invalid drawn control scrolls to its layout position; cancel `invalid` and focus with `preventScroll`.
