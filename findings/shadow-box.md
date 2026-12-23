# Shadow box diorama (`/shadow-box/`)

Measured in the test browser, headless Chromium 159.0.8154.112 with SwiftShader, at 412 px wide and device scale 2.625, on 2026-12-23. Not run on my phone yet.

Eight layers of an evening paper (sky and masthead, mountains with weather buttons, hills with the headline and a bell, woods, a village whose windows are checkboxes, a fence, a sign with a form) stand 30 pixels apart in a box, drawn by `lib/paper-stage.js` on one WebGL canvas.

## Results

| Question | Result | How it was measured |
|---|---|---|
| Do eight stacked layers each take the press where they're drawn, front blocking back? | Yes (measured) | CDP touch taps at the projected points of the bell (hills, behind the woods), a window (village) and a weather button (mountains), with the camera at 0, -14 and 14 degrees. Every tap reached its control. Live checks 1 and 2 repeat it with three layers on a 2D fixture canvas. |
| Does a press in a gap cut with `clip-path` reach the layer behind? | Yes (measured) | The bell is only visible through an arch cut in the woods. Live check 1, at 0 and 12 degrees either side. |
| Does a press above a layer's cut edge go through it? | Yes (measured) | Live check 3: a press on the woods plane above where the trees start finds the hills. |
| Can shadows land only on paper? | Yes (measured, picture) | Each layer writes its number into the stencil buffer where its picture is solid (alpha over 0.4). The shadows of the two layers in front are thrown onto its plane with a stencil test. A shadow that reaches a gap falls through to the next layer back. |
| Page check | passes | `npm run check:jank -- /shadow-box/`: one WebGL context, 26.4 MB of canvas. The total of long tasks was 19.7 s in the test browser while the box swayed for its first seconds, because SwiftShader draws about 25 sheets and shadows at 2.625 scale in software. |

## Things that bit

- With the light straight down from a slot in the top, every shadow fell behind the layer that threw it and none showed. The light now comes from the top left, so the shadows fall down and to the right of each edge.
- The hit boxes don't need anything drawn. The live checks set them with the same camera matrices on a 2D canvas, which keeps the checks off the GPU.
- `paper-stage.js` needed a general shadow plane and a stencil buffer for this. Both are new in the library, and `/paper-book/` still draws as before.
- The sign layer covered the headline in the first version. It's now a narrow board hung on two strings below the headline. The shadow box draws its shadows with one tap of the blurred copy (`shadowTaps: 1`), because four taps doubled its frame time in the test browser (see `findings/paper-book.md`).

## Not verified

- Tilting by `deviceorientation`: the test browser has no orientation sensor. The page uses the first reading as the rest position and swings the camera by up to 16 degrees.
- Frame rate on my phone. The page sends one `shadow-box-perf` report from each device.
- Screen readers: the windows have labels and a legend, the weather buttons use `aria-pressed`, the decorative layers are `aria-hidden`.

## For the index

- Hit testing: layers with `clip-path` holes, stacked by the order of `updateElementGeometry()` calls, take presses through the holes at any camera angle (measured, headless C159, `/shadow-box/`).
