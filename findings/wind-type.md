# Type in a wind tunnel (`/wind-type/`)

Measured on 2026-12-14 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used 412 × 915 at device scale 2.625 and 1280 × 915 at scale 1.

| Question | Result | Reason |
| --- | --- | --- |
| Does the mask follow the text? | WWW covered 668 cells on the phone viewport and 664 on desktop. I covered 94 on both. | The fixture averages the alpha of each 8 × 8 block in a copy of the painted HTML. |
| Does ink change the field? | The cell above the I shifted by 6.4 units. | The solver pins the letter at the middle value and averages the surrounding cells. |
| Does the vane track a tap? | At both widths a tap at 60% across and 12% down moved it to (120, 12). | The pointer uses the displayed canvas bounds to find a cell in the 200 × 100 field. |
| What happens with CanvasDrawElement disabled? | The label and support message were visible at 360 px. | The fallback moves the HTML out of the canvas and hides the controls. |

## Things that bit

The first read could return transparent pixels while the menu held the page at zero opacity. Waiting for the navigation script to remove `page-loading` fixed the visible label. The checks use separate labels on `testStage()` and a separate copy canvas.

## Not verified

Real Android touch input and sustained frame rate. Repeat the interaction on a phone and run the live checks there.

## Open idea

Compare separate stream values for each disconnected stroke with the single value used here.
