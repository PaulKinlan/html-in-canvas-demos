# A record shelf that parts (`/curtain-index/`)

Inspired by [Corentin Bernadou’s gallery on Memorables](https://memorabl.es/work/scrolling-curtain-explorations). Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used 412 × 915 at emulated scale 2.625 and 1280 × 915 at scale 1, in that order. WebGL used SwiftShader.

| Check | Result | Reason |
| --- | --- | --- |
| Does an upward drag change the selected pair? | A drag of half the canvas height moved from Flux and Echo to Nova and Noon. | A full height moves two pairs. |
| Can I find a saved pair again? | Pick, Right and two presses of Next returned to Nova and Noon with Unpick showing. | The saved set stores the pair index independently of the scroll position. |
| Can the shader return to its starting state? | 112,962 and 17,564 pixels changed by more than eight red levels on the striped fixture. All channels returned to the starting values. | The fragment shader takes its position from a uniform. |

## Things that bit

A range change can fire after each arrow key. Snapping every one-unit change back to the starting pair trapped the keyboard there. The arrow keys now move one whole pair.

## Not verified

Physical Android touch input and rendering speed. Repeat the drags on a phone and compare the live checks.

## Open idea

Try separate speed curves for the two columns.
