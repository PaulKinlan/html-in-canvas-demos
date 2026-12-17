# A crop tool that knows the layout (`/snap-crop/`)

Inspired by [Apple’s iOS screenshot crop on Detail](https://detail.design/detail/auto-snap-to-component-when-cropping-screenshot). Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used 412 × 915 at emulated scale 2.625 and 1280 × 915 at scale 1, in that order. WebGL used SwiftShader.

| Check | Result | Reason |
| --- | --- | --- |
| Can I snap both edges? | Dragging the bottom right corner from (452,456) towards (770,248) produced a 752 × 224 crop. | The right edge settled at 776 and the top left stayed at (24,24). |
| What does a tap select? | A tap inside the wind tile selected Wind. | The point is tested against the measured layout boxes. |
| Do the handles leak into the PNG? | I changed to Oslo and downloaded a 428 × 432 weather tile at each width. The inspected PNG showed the snow and temperature without the crop handles. | The export reads the plain copy made before the overlay. |

## Things that bit

The handles sit on the tile corners. Testing for a tile before a handle would replace the selection when a drag starts. I check the handles first.

## Not verified

Physical Android touch input and rendering speed. Repeat the drags on a phone and compare the live checks.

## Open idea

Add keyboard adjustment of individual edges for a custom crop.
