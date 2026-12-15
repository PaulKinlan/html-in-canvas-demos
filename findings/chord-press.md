# Embossed chord keys (`/chord-press/`)

Inspired by [Kris Puckett’s Emboss shader](https://github.com/krispuckett/SwiftUIShaders/blob/6b644a8bd4f3131401bd6765990e476352d3cdef/Sources/SwiftUIShaders/Shaders/SwiftUIShaders.metal#L51). The page uses a new GLSL fragment shader over an HTML texture.

Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with SwiftShader, CanvasDrawElement and experimental web platform features enabled. I used Playwright at 412 × 915 with emulated device scale 2.625 and 1280 × 915 at scale 1.

| Check | Result | Reason |
| --- | --- | --- |
| Do the painted keys keep their hit boxes? | Tapping the first and last keys produced C and Am. After changing the key to D, Enter on the second button played Em. | The shader changes the colour at each position and the 2D scale in the geometry update covers the full panel. |
| Are the frequencies right? | At phone width I tapped all six buttons in each of the four keys. The AudioContext was running. All 72 oscillator frequencies were within 0.001 Hz of equal temperament with A at 440 Hz. | Each button starts three triangle waves. |
| Can I still play with CanvasDrawElement disabled? | The first HTML button produced C, E and G at 360 px. | Only the shader controls disappear. |
| Can I reverse the shader settings? | On the striped HTML fixture, 13,038 and 2,318 pixels respectively changed by more than eight red levels. Every RGBA byte matched after restoring the first settings. | The second setting changes how the fragment shader samples the same texture. |

## Things that bit

The first test used orange and navy stripes with similar green values. The light calculation takes its height from the green channel and the orange is treated as lit. A greyscale test isolates the bevel.

Chromium 156 has `texElementSubImage2D()` but lacks `getElementImageDefaultSize()`. The local helper estimates the size from the backing buffer and the fractional canvas bounds on these borderless surfaces. Browsers with the native method use it directly.

## Not verified

The native size query on a newer browser and hardware rendering on Android. Listen for clicks or clipping on real speakers when several chords overlap.

## Open idea

Try a pressure-sensitive attack on a stylus.
