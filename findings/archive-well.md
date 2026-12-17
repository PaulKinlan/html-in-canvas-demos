# A whirlpool for mail (`/archive-well/`)

Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used a 412 × 915 viewport at scale 2.625 and 1280 × 915 at scale 1. [UI watch](../docs/ui-watch/2026-12-14.md) links to the original work.

| Check | Result | Reason |
| --- | --- | --- |
| Pass a 64 × 32 HTML block through the warp | 2,048 occupied pixels at rest, 510 halfway and zero at the end. Rewinding restored every original channel. | Each position samples the same source buffer. |
| Tap near the ring, switch to the next message, archive it and undo | The count went from one to two and back to one. | Each message has a separate entry in a local set. |

## Things that bit

A rectangular DOM hit box cannot follow the spiral. The message is read-only and the native controls stay below it. The animation interpolates neighbouring samples to reduce jagged edges.

## Not verified

Android hardware, sustained frame rate and screen reader output. Repeat the interactions on a phone and inspect the focus order with TalkBack.

## Open idea

Compare the CPU time with a fragment shader on a physical phone.
