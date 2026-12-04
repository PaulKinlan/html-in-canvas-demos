# /finger-shadow/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL, and again with the SwiftShader flags removed on ANGLE Metal (Apple M4 Pro), where every check gave the same numbers. Credit: Romain Guy, "Finger Shadows in Compose" at [romainguy.dev](https://www.romainguy.dev/posts/2025/finger-shadows/), with the source at [github.com/romainguy/shadow-pointer](https://github.com/romainguy/shadow-pointer): a Jetpack Compose AGSL `RuntimeShader` that models the finger as a capsule and cone-traces its soft shadow (item 4 in `docs/ui-watch/native-ui-backlog.md`).

The question: can an ElementGL WebGL 2 shader cone-trace a soft capsule finger shadow across a height map built from the layout boxes of live `<button>`, `<input type="range">`, `<select>` and checkbox controls, so that raised controls cast their own shadows and break the finger's shadow into steps, while every control stays clickable where it is drawn?

Yes. The page walks `offsetLeft` and `offsetTop` up to the form for 16 controls (six `<button aria-pressed>` pads, a `<select>`, three checkbox chips, two slider panels, two range inputs and two buttons) and passes each box, height and corner radius as `uElevRects[]`, `uElevH[]` and `uElevR[]`. For each pixel the shader takes the height of the tallest control under it, then tests a cone towards the light against a round-cone capsule from the tip (under the pointer) to a base up and away towards the hand, and against every raised block within reach. The cone's width at the occluder sets the penumbra, so the shadow is sharp and dark at contact and wide and faint high up. Because a pad's top is nearer the finger than the surface beside it, the finger's shadow lands in a different place on the pad and steps at each edge. The form keeps its hit boxes through `updateElementGeometry()`.

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | Fixture card with a button, select, range input and checkbox uploaded `630x395`, `gl.getError()=0` |
| DPR-scaled buffer | Pass | `924x1339` buffer for `352x510` CSS px at DPR `2.625` (`1.24 MP`); panel texture `924x1339`, 16 raised controls |
| Contact-dependent shadow | Pass | Ambient off, tip at (120, 60): at contact, luma under the tip `126`, darkest `122`, steepest one-pixel step `89`. With 80 px of air: under the tip `226`, darkest `165` at `76.4 px` from the tip, steepest step `7`. Lit surface `219` |
| Raised box shadow and step | Pass | A `100x70` box 16 px high: luma `116` 4 px outside its shadow side, `213` outside its lit side. With the finger 40 px up over it, `96` of `1426` samples on the box top changed by more than 25 against the same box at 0 px; `0` with no finger |
| Live panel state | Pass | Clicking Kick and setting Pad travel 100 and Hover height 75 gave Kick `16.0 -> 4.0 px` (latched), Hat `16.0 -> 24.0 px`, hover `0.75`, tip z `104.0 px`, `<output>` `"75%"`, badge `"90 px up"` |
| Hit testing | Pass | Card `510px` vs canvas `510px` (rect diff `0.00`); Reset (the bottom control) `dy=0.00px`, Hover height slider, Light select and Hat pad `dy=0.09px`, all hit at their drawn centres; scroll position saved and restored in the same task. At `1280x900` DPR 1 (scratch probe, not a page check) the card measured `518x510` against a `518x510` canvas, Reset and Touch down hit with `0.00px`, Pad travel and the select with `-0.45px` |
| No NaN pixels | Pass | 22 frames (11 hover heights from 0 to 120 px, tip on a box corner, two lights, hard and soft cones): darkest luma `87`, brightest `227`, inside the allowed 31 to 244 |
| Reduced-motion determinism | Pass | Hover height snapped to `0.10` with no tween; `0` of `910928` bytes differ between two frames; `.motion-warn` shown and cleared |
| Canvas smoke check | Pass | `fs-canvas` `924x1339` (`1.24 MP`, `9.4 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, no horizontal overflow (`412/412`), `100.0%` drawn |

A frame-rate probe that sent one `pointermove` a frame for 3 seconds counted `58` frames (about `19` a second) on SwiftShader and `182` (`60.5` a second) on the M4 Pro, both at `924x1339`.

## Things that bit

- My first sphere test used a one-edge cone model: the pixel is open by how far the ray passes outside the sphere, measured in cone widths. That keeps a full black core however high the finger is (darkest luma `127` at 80 px against `122` at contact, in the first run), because a sphere narrower than the cone is still treated as a wall. Capping the blocked share at the sphere's area, `min(1, (r / w)²)`, lets the core lighten as the finger lifts (`165` at 80 px) and fades the shadow along the finger towards the hand.
- With the light at the upper right and the finger coming from the lower right, the shadow of the finger ran straight down the panel and did not read as a finger. Moving the window light to the upper left puts the shadow at an angle beside the finger, and the pads' own shadows fall down and to the right as most interfaces draw them.
- The receiver sits on the height map: the cone starts at the top of the control under the pixel, not at the surface, and that is what makes the step. The box check measures it as `96` of `1426` samples on a box top that change when the same box is set to 0 px.
- The finger lands on whatever is under the tip: the page computes the height under the pointer from the same boxes and adds it to the tip height, so a press on a pad stops on its top, not inside it. That height is tweened over 110 ms so the tip does not jump at pad edges.
- `texElementSubImage2D()` gives straight alpha. The controls are composited with `mix(surface, tex.rgb, tex.a)` and then shaded, so the finger shadow darkens the controls too.
- The page draws on demand (a pointer move, a control change or a paint event) and runs frames only while a clock-timed tween is moving. It never writes the same text into an `<output>` again, which would fire another paint.
- The card is a direct child of `<canvas layoutsubtree>`. I sized it with `left: 0; top: 0` and `--card-w`/`--card-h` copied from `canvas.clientWidth`/`clientHeight` instead of `inset: 0`, and the hit check measured `0px` between card and canvas heights.

## Not verified

- Physical touch, pen hover and pen pressure on Chrome 159 for Android. Pressure lowers the tip (`smoothstep` over pressure 0 to 0.35), and a leaning pen points the finger along `azimuthAngle`, but only synthetic mouse events were sent here.
- Hardware GPU frame pacing on a phone. The probe numbers above are from headless SwiftShader and an Apple M4 Pro.
- The automated scroll jank budget (`npm run check:jank` needs Playwright, which is not installed here).
- The 2D `drawElementImage()` fallback, which draws one flat blurred ellipse and only runs where WebGL 2 `texElementSubImage2D()` is missing.
- The wheel raises and lowers the finger only with Alt or Shift held or a mouse button down, and only then calls `preventDefault()`, so a plain wheel over the panel scrolls the page (the panel sits in the middle of the reading column at `1280x900`). Shift turns the wheel sideways on some systems, so `deltaX` is read when `deltaY` is 0. I did not test this with a real mouse or trackpad.

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 9 checks pass on a `924x1339` canvas (`1.24 MP`, `9.4 MB`) with 16 raised controls, on SwiftShader and on an Apple M4 Pro. An ElementGL shader can treat each control's `offsetLeft`/`offsetTop` box as a raised block and cone-trace a capsule finger shadow over it: luma under the tip is `126` at contact and `226` at 80 px up, a 16 px block casts its own shadow (`116` against `213`) and moves the finger shadow on its top at `96` of `1426` samples, and the bottom control hits at its drawn position with `0.00px` offset. A one-edge cone test keeps a black core at any height; capping it at the sphere's share of the cone fixes that.
