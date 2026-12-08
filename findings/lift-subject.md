# Lift a subject from the background (`/lift-subject/`)

Measured in headless Chrome Canary `161.0.8207.0` (2026-12-08) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`) on SwiftShader WebGL. Credit: Apple's iOS 16+ "Lift a subject from the photo background" ([support.apple.com](https://support.apple.com/guide/iphone/lift-a-subject-from-the-photo-background-iphfe4809658/ios)), from `docs/ui-watch/native-ui-backlog.md` (P2, item 9).

The question: can one ElementGL WebGL 2 fragment shader derive an iOS-style contour shimmer and lifted shadow strictly from the alpha gradient of a transparent `<img>` inside a live card, then hand the cutout to native HTML5 drag and drop while the card's text stays selectable and its buttons stay clickable?

Yes. The `<article>` card and its `<figure>` have transparent CSS backgrounds so the uploaded texture alpha inside the `<img>` layout rectangle (`uImgRect`) is the botanical SVG cutout silhouette (including its two inner fenestration holes) and nothing else. The fragment shader paints the dark studio card and radial photo plate behind it, dims the plate when lifted, samples a 9-tap soft cast shadow offset below the cutout, lifts the cutout 7 px at 1.075x scale, and computes two Sobel alpha-gradient kernels (1.5 px and 3.0 px) restricted to `uImgRect` to drive a travelling wave and iridescent contour rim. A 350 ms pointer hold or tapping **Lift subject** calls `navigator.vibrate?.(15)` and enables `draggable="true"` on the `<img>`; `dragstart` paints a 160x160 cutout bitmap onto a temporary 2D canvas for `dataTransfer.setDragImage()`, retires that canvas on the next frame, and passes JSON metadata to the scrapbook drop zone below. A touch-accessible **Send to scrapbook** button performs the same transfer without pointer drag.

## Measured results (`412x915`, DPR `2.625` and `1280x900`, DPR `1`)

| Check | Result | Measured detail (`412x915` DPR `2.625`) | Measured detail (`1280x900` DPR `1`) |
| --- | --- | --- | --- |
| ElementGL upload | Pass | `578x578` fixture texture uploaded, `gl.getError()=0` | `220x220` fixture texture uploaded, `gl.getError()=0` |
| DPR-scaled buffer & memory | Pass | `931x1187` for `355x452` CSS px (`1.11 MP`, `8.53 MB` guard total); card texture `932x1187` | `520x452` for `520x452` CSS px (`0.24 MP`, `1.89 MB` guard total); card texture `520x452` |
| Contour shimmer strictly on alpha boundary | Pass | `16458` bright contour shimmer px (`2619` along inner fenestration holes), `0` of `15876` px on transparent corners | `2620` bright contour shimmer px (`425` along inner fenestration holes), `0` of `2500` px on transparent corners |
| Lift dim, luminous rim & cast shadow | Pass | Backdrop corner luma `34.1 -> 15.0` (`56%` dimmer), `30729` lift-rim px, `6355` deep cast-shadow px (zone mean luma `44.6`) | Backdrop corner luma `34.1 -> 15.0` (`56%` dimmer), `4646` lift-rim px, `927` deep cast-shadow px (zone mean luma `46.0`) |
| 350 ms hold, `dragstart` bitmap & scrapbook `drop` | Pass | Hold lifted=`true` (`draggable=true`, `vibrate` calls=`1`); `160x160` drag bitmap, JSON `id=monstera-04`, `dragover` prevented; drop count `0 -> 1`, button count `-> 2`, textarea logged both | Same: hold lifted=`true`, `160x160` drag bitmap, drop `0 -> 1`, button `-> 2`, textarea logged both |
| Bottom button hit testing & text selection | Pass | Card `452px` vs canvas `452px` (rect diff `0.00`); Lift `dy=0.00px`, Send `dy=0.00px`, body `<p>` `dy=-0.30px`, `<img>` `dy=0.01px`; `139` chars selected; scroll restored | Card `452px` vs canvas `452px` (rect diff `0.00`); Lift `dy=0.00px`, Send `dy=0.00px`, body `<p>` `dy=0.13px`, `<img>` `dy=-0.05px`; `139` chars selected; scroll restored |
| Reduced-motion determinism | Pass | `0` of `1336336` bytes differ across two lifted frames at `uClock=0` (`49782` bright contour px); `.motion-warn` shown and cleared | `0` of `193600` bytes differ across two lifted frames at `uClock=0` (`7578` bright contour px); `.motion-warn` shown and cleared |
| Canvas smoke & overflow | Pass | `100.0%` drawn, `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `timedReadbacks=false`, `0` JS errors, `412/412` (`0` overflow), all 4 `show-code` blocks loaded | `100.0%` drawn, `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `timedReadbacks=false`, `0` JS errors, `1280/1280` (`0` overflow), all 4 `show-code` blocks loaded |

## Things that bit

- A `1px` CSS border on `.ls-viewport` snapped to `2` device pixels (`0.762 CSS px`) at DPR `2.625`, making the canvas's inner height `450.48 CSS px`. `canvas.clientHeight` rounded that down to `450` (`Math.round(450 * 2.625) = 1181`), while `ElementGL`'s `ResizeObserver` read `contentBoxSize` and allocated `1183 px`, causing a `2 px` buffer-check failure and `-0.41 px` button offset. Replacing the outer border with `box-shadow: 0 0 0 1px #1e293b` and checking buffer dimensions against `getBoundingClientRect()` brought both `rectDiff` and button `dy` to `0.00 px`.
- Keeping `draggable="true"` on the `<img>` before lifting collides with pointer hold on desktop browsers, because slight pointer drift triggers a native image drag before 350 ms elapse. Starting with `draggable="false"` and switching to `draggable="true"` when lifted avoids that conflict.
- SVG data-URI images decode asynchronously in headless fixtures. Calling `await img.decode()` before `nextPaint()` and `stage.upload()` prevented empty textures on the first fixture draw.
- Without excluding `insideImgBox` when compositing the unmodified `rawTex` back over the card, lifting the cutout left an unscaled ghost of the original `<img>` underneath the lifted silhouette. Drawing `rawTex` only outside `uImgRect` keeps header, caption, body text and buttons at 1:1 while the subject lifts cleanly above its shadow.

## Not verified

- Physical long-press feel, haptic vibration (`navigator.vibrate(15)`), real drag-image rendering by the OS compositor, and touch text selection on Chrome for Android. Headless Chrome Canary on macOS was used for all automated checks.
- Real GPU frame pacing (headless runs on SwiftShader WebGL).
- The 2D `drawElementImage()` fallback (draws a simple lifted box outline) and plain-HTML CSS drop-shadow fallback when HTML-in-canvas is disabled; only the WebGL 2 `ElementGL` route was exercised in Canary with `--enable-blink-features=CanvasDrawElement`.
- `npm run check:jank` scroll budget (requires Playwright).

## For the index

Chrome Canary `161.0.8207.0` (2026-12-08), input and WebGL: Sobel alpha-gradient contour shimmer derived from a transparent cutout `<img>` in one `ElementGL` canvas lit `16458` edge pixels (including `2619` along inner fenestration holes) with `0` of `15876` shimmer pixels on the transparent background, dimmed the studio backdrop `56%`, cast a soft offset shadow, handed a `160x160` cutout drag bitmap into native HTML5 drag and drop after a 350 ms hold, and kept body text selectable (`139` chars) and bottom buttons hit-tested at `0.00px` offset (`931x1187`, `1.11 MP`, `8.53 MB`, 8/8 checks passing at `412x915` DPR `2.625` and `1280x900`).
