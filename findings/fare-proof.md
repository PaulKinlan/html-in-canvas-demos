# A ticket that shows its edits (`/fare-proof/`)

Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used a 412 × 915 viewport at scale 2.625 and 1280 × 915 at scale 1. [UI watch](../docs/ui-watch/2026-12-14.md) links to the original work.

| Check | Result | Reason |
| --- | --- | --- |
| Compare a white HTML swatch with a black one, then swap them | All 2,048 pixels changed each way. The two directions produced blue and pink respectively. | The change threshold is 16 levels in any RGB channel. |
| Change 08:36 to 10:12 and back | 9,888 changed pixels at phone width and 9,846 at desktop width. Both returned to zero. | The printed fare and bar pattern depend on the train. |
| Keep a fare, then select 01B and 16:45 | The count reset to zero on pinning. The new fare was £101. | The new comparison uses the last print kept by the reader. |

## Things that bit

Saving the first raster as the baseline left 1,423 changed pixels on the phone viewport and 3,082 on desktop after restoring the original train. I now pin the second print after the initial draw. The precise cause of the first raster difference is unverified.

## Not verified

Android hardware, sustained frame rate and screen reader output. Repeat the interactions on a phone and inspect the focus order with TalkBack.

## Open idea

Try a font swap and separate changes to the text from changes to its rasterisation.
