# Mending a fractured poster (`/glass-repair/`)

Inspired by [Kris Puckett’s Shatter Glass shader](https://github.com/krispuckett/SwiftUIShaders/blob/6b644a8bd4f3131401bd6765990e476352d3cdef/Sources/SwiftUIShaders/Shaders/SwiftUIShaders.metal#L2220). The page uses a new GLSL fragment shader over an HTML texture.

Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with SwiftShader, CanvasDrawElement and experimental web platform features enabled. I used Playwright at 412 × 915 with emulated device scale 2.625 and 1280 × 915 at scale 1.

| Check | Result | Reason |
| --- | --- | --- |
| Can I pick every piece? | All 24 centres mapped back to their own piece. Two taps at the same position left 23 pieces to fit. | The CPU and shader use the same array of points. A fitted piece keeps its flag. |
| Does a fast swipe leave gaps in the track? | A horizontal stroke across the middle after those taps left 12 pieces at each width. | The pointer code samples the space between events every 12 design pixels or less. |
| Is there a keyboard route? | After Crack again, 24 presses of Enter on Mend one completed the poster. | The same flags drive the progress element and the shader. |
| Can I reverse the shader settings? | On the striped HTML fixture, 131,661 and 19,370 pixels respectively changed by more than eight red levels. Every RGBA byte matched after restoring the first settings. | The second setting changes how the fragment shader samples the same texture. |

## Things that bit

A crack belongs to both neighbouring pieces. The seam disappears when both flags are set. I clamp the displaced texture samples inside the artwork to avoid a dark fringe.

Chromium 156 has `texElementSubImage2D()` but lacks `getElementImageDefaultSize()`. The local helper estimates the size from the backing buffer and the fractional canvas bounds on these borderless surfaces. Browsers with the native method use it directly.

## Not verified

The native size query on a newer browser and hardware rendering on Android. Check whether a fingertip can reach thin shards near the edges on a real phone.

## Open idea

Try detecting an entire contiguous fitted region and lifting it as a single piece.
