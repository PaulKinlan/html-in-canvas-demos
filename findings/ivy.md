# A vine that grows along the lines (`/ivy/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Does a `Range` give the boxes of lines of text in a drawable element? | yes | `getClientRects()`, one or more for each line, after wrapping. |
| At what size? | the size last drawn | Drawn at 60%, a 240 px element and its lines come back 144 px wide. Divide by the element's own box and multiply by `offsetWidth`. |
| Are they right in the `paint` event that follows an edit? | yes | A paragraph that wrapped to a third line had three boxes in the handler. |
| Can drawn things go behind the letters and in front of the wall? | yes | Two layers of pieces with the element's picture between them. |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), the left edge of the wall was black. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.

## Not verified

- Speed on the phone: `ivy-perf` report after 2.5 seconds of growing.

## For the index

- `Range.getClientRects()` on drawn text is up to date in the `paint` event of an edit, and is in the drawn size (Chromium 157).

## Open ideas

- Two readers with a vine each on the same page, and the lines go to whoever gets there first.
