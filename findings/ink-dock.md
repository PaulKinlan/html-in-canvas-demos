# A toolbar that reads its backdrop (`/ink-dock/`)

Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used a 412 × 915 viewport at scale 2.625 and 1280 × 915 at scale 1. [UI watch](../docs/ui-watch/2026-12-14.md) links to the original work.

| Check | Result | Reason |
| --- | --- | --- |
| Choose black or white over every 8-bit grey | The smallest calculated ratio was 4.61 to 1 for opaque ink. | The comparison uses linear-light luminance. This says nothing about the contrast of antialiased edges. |
| Reverse a solid mask over two HTML backgrounds | The output was black over white and white over black. | The mask supplies opacity and the poster supplies luminance. |
| Tap Save and Next, then activate Next with Enter | The count went to one, the poster changed from Orbit to Pulse, then to Pitch, and the count stayed at one. | Both native buttons keep the geometry of the 2D draw. |

## Things that bit

An RGB inversion can turn mid-grey into almost the same grey. I chose between two endpoints instead. The button outline can reverse partway through a stroke.

## Not verified

Android hardware, sustained frame rate and screen reader output. Repeat the interactions on a phone and inspect the focus order with TalkBack.

## Open idea

Compare per-letter and per-pixel choices on a moving target with a low-vision reader.
