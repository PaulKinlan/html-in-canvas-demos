# Paper engineering book (`/paper-book/`, `lib/paper-stage.js`)

Measured in the test browser, headless Chromium 159.0.8154.112 with SwiftShader, at 412 px wide and device scale 2.625, on 2026-12-23. Nothing here has been run on my phone yet.

`lib/paper-stage.js` is new: one `ElementGL` canvas that draws drawable children as flat sheets in 3D, with paper grain, light, soft shadows on the table, and a hit box for every sheet set in drawing order. The other paper pages in this group use it too.

## Results

| Question | Result | How it was measured |
|---|---|---|
| Which element does a press find when two hit boxes in a WebGL canvas overlap? | The one whose `updateElementGeometry()` call came last (measured) | Two children with the same matrix. Set A then B: B is found. Set A again with the same matrix: A is found. DOM order and `z-index` on the children made no difference. Live check 1. |
| Does a hole cut with `clip-path` let a press through to the sheet under it? | Yes (measured) | A page with `clip-path: path(evenodd, ...)` and a square hole, set over another sheet. In the hole `elementFromPoint()` finds the sheet under it, on the page it finds the page. Live check 2. |
| Does a range input drag on a page that lies back under a perspective camera? | Yes (measured) | CDP touch drag along the drawn slot on the far page of spread 2 moved the "nights" input from 3 to 6. A check also finds the `<input>` at the drawn thumb of a page tilted 55 degrees with a perspective row. Live check 3. |
| Can an element be typed into on a pop-up panel that leans 15 degrees off upright? | Yes (measured) | CDP tap on the drawn input of the booth, then keyboard typing: the input had focus and the value "Paul". |
| Can a paper wheel be the only pointer control for a `<select>`? | Yes (measured) | A touch drag round the rim turned the wheel 90 degrees and set the select to Edinburgh. The finger's position is cast back onto the page plane with the inverse of the camera matrix. Changing the select turns the wheel the other way. Live check 5 covers the arithmetic. |
| Is an `inert` sheet still hit tested? | No (measured) | The wheel was inert at first, and `elementFromPoint()` on it returned the page underneath. |
| Does a pop-up made of two panels glued across the fold lie flat when shut and stand up at 180 degrees? | Yes (measured, arithmetic) | Live check 4. |
| Do Tab and screen readers stay on the open spread? | Tab does (measured) | Every sheet outside the open spread has `inert`. Live check 6. Screen readers not verified. |
| Page check | passes | `npm run check:jank -- /paper-book/`: no layout shift, scrolling, focus moves or blank canvas, one WebGL context, 27.1 MB of canvas. |

## Things that bit

- The test scripts called `page.setViewportSize()`, which put `devicePixelRatio` back to 1, so the textures looked sharp at 380 px and would have been blurry on a phone. Launching with `--window-size=412,915` and `viewport: null` and no other size call keeps 2.625.
- `getElementImageDefaultSize()` answers in canvas pixels (525 by 252 for a 200 by 96 button at 2.625), so the textures are at device resolution only when the canvas buffer is.
- A sheet drawn with its plain paper back straight after its front covered the front. Only the side that faces the camera is drawn now.
- The wheel's labels are children of the wheel, so `e.target` on a press is a `<span>` and not the wheel.
- Paul, 23 Dec 2026: the six paper pages had z-buffer faults and looked low quality. `paper-stage.js` drew only in the page's order, with no depth buffer, so sheets that cross (the star book's panels and leaves, a page turning through a pop-up) came out wrong at some angles. It now has a depth buffer as well as the order. Pages lying in the same plane then fought over the same depth (the turned page flickered grey), so each draw is pulled a little towards the camera with `polygonOffset()` by its place in the order, and the page piles have a real thickness, with pop-ups and attachments lifted off the page they sit on. Shadows are depth tested but write no depth.
- The shadows were blocky at the edge of each mip level. Four taps of the smaller copy smooth them. Measured in the test browser (Chromium 159, software rendering, 412 px at 2.625): four taps made the shadow box, which throws 14 shadows a frame, take 1,083 ms a frame against 500 ms before, and its first live check timed out. `paperStage()` takes `shadowTaps`, and the shadow box asks for 1. The other pages stay at one frame a screen refresh (16.7 ms median) with four.
- Sheets are lit by how square they are to the light (half-lambert, `lambert = 0.3` by default), so a panel turned away from the light is darker than one facing it.

## Not verified

- Frame rate, and whether the text on the far page is readable, on my phone (Chrome on Android). The page sends one `paper-book-perf` report from each device.
- Screen readers: the shut spreads are `inert`, the flap is a button with `aria-expanded`, the wheel is `aria-hidden` and the `<select>` next to it carries the value. Not tried with TalkBack.
- Mipmaps and anisotropic filtering on a phone GPU. The test browser has no anisotropic filtering extension.

## For the index

- Hit testing: in a WebGL canvas the element whose `updateElementGeometry()` was called last wins where hit boxes overlap, whatever the DOM order or `z-index` (measured, headless C159, `/paper-book/`).
- Hit testing: a `clip-path` hole in a drawable element passes the press to the element whose box is under it (measured, headless C159, `/paper-book/`).
- Forms: a range input drags natively on a sheet drawn at a slant under a perspective camera (measured, headless C159, `/paper-book/`).
