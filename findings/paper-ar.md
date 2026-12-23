# A form on paper, through the camera (`/paper-ar/`)

Idea 31 ("Paper AR") of the "Ambitious HTML-in-canvas experiences" list. Measured in headless Chromium (the banner reports Chrome/159, software rendering, 412 px wide, touch through CDP) on 2026-12-23, with the page's moving test sheet and Chromium's fake camera. Not yet tried with a real camera and a printed marker.

| Question | Result | Notes |
|---|---|---|
| Can a hit box follow a pose from camera frames every frame? | yes | The homography from the marker's corners, with the card's size before it and the cover fit after it, is written as a 4 by 4 DOMMatrix with its perspective terms (`m14`, `m24`) and given to `updateElementGeometry()`. Live check: `elementFromPoint()` finds a drawn button at the mapped middle and not at its old place. Tested by touch on the moving test sheet: three stamps tapped, the same three checked. |
| Is anything drawable read back? | no | Each frame is drawn into a 180 pixel wide plain canvas made with `willReadFrequently` and read there. `check:jank` counts 0 reads. |
| Can a small tracker with no library find the marker? | yes, on test frames | Adaptive threshold, the biggest hollow dark piece, corners by farthest points, orientation from the small square. Live check: a turned, sheared, shaded frame gives corners within 0.83 px of the true ones, in 15.4 ms for the first call and about 1.5 ms a frame after that (180 by 240). |
| Does the card look printed on the paper? | yes, with multiply blending | White in the card leaves the camera's paper alone and ink darkens it, so the card takes the paper's shading and colour. |

## Things that bit

- `ElementGL` keeps its textures private, so the page keeps the object `upload()` returns and binds its texture for its own homography program.
- The orientation sample has to sit in the middle of the small square (17% along the diagonal); at 20% it was on the square's edge.
- An earlier shader that lifted dark ink towards the paper colour turned the card's white grey, which drew a visible box round it. Only near-black ink is lifted now.

## Not verified

- A real camera and a printed marker: focus, motion blur, glare, a marker at a steep angle, and the tracker's time per frame on the phone. The page sends `paper-ar-perf` (frames a second and tracker milliseconds) after three seconds of tracking.
- Corner jitter on a real camera. The corners are smoothed with a factor of 0.55 a frame.
- The marker shown on a second screen instead of paper (screen glare and moiré).

## For the index

- A projective DOMMatrix made from a homography works as a `canvasTransform`: a drawn element's hit box follows a camera-tracked plane in perspective.
- Camera tracking needs no readback of the drawable canvas: read a small plain copy of the frame.

## Open ideas

- Two markers, two forms, and a drag from one sheet of paper to the other.
- Use the paper's corners from the tracker to cut the camera image of the paper into the card's background, so the card shows the real paper's texture at full resolution.
