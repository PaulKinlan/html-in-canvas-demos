# A cross-stitch typesetter (`/stitch-type/`)

Measured on 2026-12-14 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used 412 × 915 at device scale 2.625 and 1280 × 915 at scale 1.

| Question | Result | Reason |
| --- | --- | --- |
| Does the mask follow the text? | WWW covered 668 cells on the phone viewport and 664 on desktop. I covered 94 on both. | The fixture averages the alpha of each 8 × 8 block in a copy of the painted HTML. |
| How many stitches does BLOOM need? | 662 at phone width and 661 on desktop. | A small change in raster coverage can push a square across the half-coverage cut-off. |
| Does the download keep edits? | A horizontal swipe removed 38 stitches at each width. The downloaded SVG contained 624 paths on the phone viewport and 623 on desktop. Restore returned both counts to their original values. | The preview and the SVG read the same edited array. |
| What happens with CanvasDrawElement disabled? | The label and support message were visible at 360 px. | The fallback moves the HTML out of the canvas and hides the controls. |

## Things that bit

The first read could return transparent pixels while the menu held the page at zero opacity. Waiting for the navigation script to remove `page-loading` fixed the visible label. The checks use separate labels on `testStage()` and a separate copy canvas.

## Not verified

Real Android touch input and sustained frame rate. Repeat the interaction on a phone and run the live checks there.

## Open idea

Compare sampling the ink at different scales before sending the chart to a printer.
