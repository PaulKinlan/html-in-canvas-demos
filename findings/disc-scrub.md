# CD scrubber (`/disc-scrub/`)

Measured in headless Chrome Canary `161.0.8207.0` (2026-12-08) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`). Credit: Daniel Kuntz, "SwiftUI + Swift.Shader CD" ([gist.github.com](https://gist.github.com/dkun7944/e1e7e6bfed0362bc510c1766d5dc1428)), logged in `docs/ui-watch/native-ui-backlog.md` (P2, item 8).

The question: can one `ElementGL` WebGL 2 canvas map a live rectangular HTML label and `<ol>` tracklist into polar CD coordinates with velocity-driven optical diffraction streaks, scrub an offline WAV `<audio>` element through inverse polar pointer mapping, and keep bottom linear transport controls aligned via `updateElementGeometry()`?

Yes, with a clear boundary between linear and nonlinear hit testing. One `ElementGL` canvas uploads two `drawable` sections (`#ds-label` and `#ds-deck`) via `texElementSubImage2D()`. In mode `0`, the fragment shader maps `#ds-label` into `(r, theta)` concentric rings on the spinning optical disc and adds anisotropic diffraction rainbow streaks plus specular blades driven by angular velocity, angular acceleration and pointer tilt. In mode `1`, it draws `#ds-deck` linearly underneath so one `updateElementGeometry()` matrix (`scale(u, u, 1).translate(0, discH)`) aligns Play/Pause, the timeline `<input type="range">` and the editable title `<input type="text">` within sub-pixel precision. Single-matrix `updateElementGeometry()` can't represent a polar wrap on a spinning disc, so `#ds-label` sets `pointer-events: none` and canvas pointer listeners invert `(r, theta)` to scrub playback and route taps back to the `<ol>` track buttons.

| Check | Result | Measured detail (`412x915` DPR `2.625` / `1280x900` DPR `1`) |
| --- | --- | --- |
| Texture upload and shader | Pass | Fixture uploaded `630x630` (mobile) / `240x240` (desktop), `gl.getError()=0` |
| DPR-scaled buffer and memory | Pass | Mobile `927x1188` for `353x452` CSS px (`1.10 MP`, `8.4 MB` steady, `11.4 MB` peak; label `927x735`, deck `927x452`); desktop `518x470` (`0.24 MP`, `1.9 MB` steady, `2.3 MB` peak) |
| Polar `(r, theta)` remap pixels | Pass | 0 deg outer-L `rgb(215,37,39)`, outer-R `rgb(29,201,73)`, inner `rgb(36,100,227)`, hub `rgb(5,6,10)`; `+90 deg` moved red to 12 o'clock `rgb(219,42,36)` |
| Diffraction streak brightness vs spin | Pass | Rest (`omega=0`, `accel=0`): mean luma `42.3`, peak `90`, chroma `26.7`. Fast spin (`omega=15`, `accel=45`): mean luma `111.6` (`+69.3`), peak `255`, chroma `66.0` |
| Offline PCM WAV `<audio>` and polar scrub | Pass | 16-bit PCM WAV Blob loaded (`24.00 s`); `+90 deg` drag from `3.00 s` moved `#ds-scrub` to `4.50 s` (`0.00 s` err) and `<audio>.currentTime` to `4.50 s` (`0.00 s` err) |
| Linear deck hits vs curved tracklist | Pass | Mobile DPR `2.625`: Play `dy=-0.31px`, range `dy=-0.37px`, title `dy=-0.42px` (desktop DPR `1`: all `0.00px`). Track 01 at `1.2 rad`: linear DOM missed polar arc by `99.7 px` (mobile) / `107.3 px` (desktop); inverse-polar router hit Track 1 (`0.00000` UV err) |
| Reduced motion determinism | Pass | `0` of `1336336` bytes (mobile) / `193600` bytes (desktop) differed at `uClock=0, uOmega=0`; `prefers-reduced-motion: reduce` checked `#chk-reduced` and mounted 1 `.motion-warn`, cleared when restored |
| Canvas smoke and fallbacks | Pass | `100.0%` drawn, `lost=0`, `openSnapshots=0`, `0` JS errors, `412/412` and `1280/1280` overflow. `?route=2d` (`4.2 MB`) and plain HTML (`--disable-blink-features=CanvasDrawElement`) passed with `0` errors and `0` overflow |

## Things that bit

- Calling `drawFrame()` before the first `paint` event threw `InvalidStateError: No cached paint record for element` on the `?route=2d` fallback route. WebGL avoided it because `stage.has(labelEl)` was false until the first paint; adding `if (!state.paints) return;` to `draw2D()` fixed it cleanly.
- Single-matrix `updateElementGeometry()` can align `#ds-deck` at `translate(0, discH)` to within `0.42 px` at DPR `2.625` (`0.00 px` at DPR `1`), because the deck stays linear. On the polar-mapped `#ds-label` above it, Track 01's rectangular DOM box sits `99.7 px` away from its rendered curved arc at `1.2 rad`, so curved track selection needs inverse-polar pointer routing rather than DOM hit testing.
- `window.__gfx.memory()` returns an object (`{ bytes, canvases, largest, removed }`) rather than a bare number. Reading `.bytes` fixed the live check memory readout.
- Chrome's native `<audio controls>` floors fractional seconds (`7.5 s -> 0:07`), whereas `Math.round()` showed `0:08` on the canvas deck. Switching `formatTime()` to `Math.floor()` kept both timers aligned.

## Not verified

- Audible playback of the offline synthesised PCM WAV through physical speakers or headphones, physical touch scrubbing feel, keyboard/TalkBack navigation of the `<ol>` tracklist and hardware GPU frame pacing on Chrome for Android. Headless Chrome Canary on macOS runs without audio output or physical touch.
- `npm run check:jank -- /disc-scrub/` (Playwright jank audit was not run in this isolated branch pass).

## For the index

Chrome Canary `161.0.8207.0` (2026-12-08), media and WebGL: one `ElementGL` canvas (`927x1188`, `1.10 MP`, `8.4 MB` at `412x915` DPR `2.625`) mapped a rectangular live HTML `<ol>` tracklist into polar CD coordinates with velocity-driven optical diffraction streaks (`+69.3` mean luminance, chroma `26.7 -> 66.0`) and scrubbed an offline 24 s PCM WAV `<audio>` element within `0.00 s` via inverse polar dragging. Linear transport controls below the disc hit within `0.42 px` via `updateElementGeometry()`, while the spinning curved tracklist missed linear single-matrix DOM boxes by `99.7 px` and required inverse-polar pointer routing.
