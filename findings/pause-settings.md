# Settings that change the game behind them (`/pause-settings/`)

Measured in headless Chromium 159.0.8154.112 (SwiftShader WebGL, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can one WebGL canvas draw a 3D scene and a live form over it? | yes | One `ElementGL` context and one fragment shader: mode 1 draws the scene from uniforms with no texture, mode 0 draws the HUD, subtitles and menu from `texElementSubImage2D()` textures. |
| Does a setting that is a shader uniform reach the next frame? | yes | Brightness dragged with the mouse, 12 input events: every one was drawn in the first frame after it, median 21.4 ms from the event's `timeStamp` to the draw. The software renderer drew about 20 frames a second here, so most of that is waiting for the frame. |
| Does a setting that is CSS (HUD size) reach the next frame? | yes, here | 4 changes: the paint event that names the HUD came in the first frame every time, median 26.5 ms. Live check: a custom property change on a drawn element raised a paint event naming it before the next animation frame callback ran. |
| Does a range moved by script raise a paint event in the first frame? | yes | Live check. |
| Can a direct child of a drawable canvas be placed with `position: absolute`? | no | Live check: it computes to `static`. The page lays the three children out in normal flow and chooses where to draw each one in script. |
| Does a form parked with `updateElementGeometry()` at a scale of 0.001 stop taking taps? | yes | Live check: the hit at the button's old middle goes to the canvas. The closed menu is parked and `inert`. |
| Can the blurred scene keep up while paused? | not in the test browser | Four shadings per pixel ran at under 25 frames a second in SwiftShader, so the page switched itself to a plain dim after 30 slow frames and then ran at 54. It sends a `pause-settings-blur-off` report when that happens on a real device. |

## Things that bit

- I first placed the HUD, subtitles and menu with `position: absolute`. All three drew at the canvas's own place on the page, off the canvas, because direct children of the canvas ignore it.
- The scene quad needs a texture bound in `ElementGL.quad()`, so it borrows the HUD's and the shader's scene mode never reads it.
- The grid floor needs its line width without `fwidth()`, because the blur calls the scene function inside a loop and the floor is inside a branch. The width comes from the distance along the ray instead.
- The ring colours, sun bands and star field use the whole-number hash from PR 190, not `fract(sin())`.

## Not verified

- Phone frame rate with the blur, and whether it switches itself off there (`pause-settings-blur-off` report).
- Input-to-frame time on the phone. The page sends `pause-settings-latency` after 10 uniform and 3 HTML changes.
- The colour vision filters were checked by eye only. The matrices are Machado et al. (2009) at full severity.
- Dragging a range by touch on the projected menu, and the native select picker opening from a drawn select on Android.
- A real gamepad: Start pauses, the d-pad moves focus through the menu and changes ranges and selects.

## For the index

- `position: absolute` on a direct child of a `layoutsubtree` canvas computes to `static` (Chromium 159).
- A shader uniform set in an `input` handler and a CSS change on a drawn element both reached the screen in the first frame after the event in the test browser.
