# Tuning a damaged picture (`/signal-dial/`)

Inspired by [Kris Puckett’s Datamosh shader](https://github.com/krispuckett/SwiftUIShaders/blob/6b644a8bd4f3131401bd6765990e476352d3cdef/Sources/SwiftUIShaders/Shaders/SwiftUIShaders.metal#L1895). The page uses a new GLSL fragment shader over an HTML texture.

Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with SwiftShader, CanvasDrawElement and experimental web platform features enabled. I used Playwright at 412 × 915 with emulated device scale 2.625 and 1280 × 915 at scale 1.

| Check | Result | Reason |
| --- | --- | --- |
| Does tuning work by touch? | A tap at 134 of 780 design pixels set channel 7. Seek visited 18, 31 and 7. | The range maps the full image width onto channels 1 to 36. |
| What happens one step off a station? | Left from 7 displayed 86% signal. The check found exactly three channels with zero loss. | Each step costs one seventh of the signal. The block thresholds stay fixed while tuning. |
| Does Seek still work with CanvasDrawElement disabled? | At 360 px Seek changed the original HTML to RACE. | The dial and station list work independently of the picture. |
| Can I reverse the shader settings? | On the striped HTML fixture, 103,096 and 14,968 pixels respectively changed by more than eight red levels. Every RGBA byte matched after restoring the first settings. | The second setting changes how the fragment shader samples the same texture. |

## Things that bit

Sampling past the bottom edge could pick up a transparent row from the rounded texture size. The displaced samples stop just inside the image.

Chromium 156 has `texElementSubImage2D()` but lacks `getElementImageDefaultSize()`. The local helper estimates the size from the backing buffer and the fractional canvas bounds on these borderless surfaces. Browsers with the native method use it directly.

## Not verified

The native size query on a newer browser and hardware rendering on Android. Check how quickly the dial responds during a continuous drag on a phone.

## Open idea

Compare the fixed block pattern with errors carried forward from a previous video frame.
