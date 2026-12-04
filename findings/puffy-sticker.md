# Live-sticker finishes (`/puffy-sticker/`)

Measured in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`) on SwiftShader WebGL. Credit: Apple's iOS 17 Live Stickers and their Outline, Comic, Puffy and Shiny effects ([apple.com](https://www.apple.com/newsroom/2023/06/ios-17-makes-iphone-more-personal-and-intuitive/)), item 2 of the native UI backlog in `docs/ui-watch/native-ui-backlog.md`.

The question: can an ElementGL WebGL 2 page jump-flood a distance field from an uploaded card's alpha and inflate live `<button>`, `<label>`, `<img>` and `<h2>` elements into lit sticker pillows with die-cut borders, halftone and foil finishes, while the controls stay clickable where they are drawn?

Yes. The card is uploaded with `texElementSubImage2D()`. On the same ElementGL context a seed pass sorts each texel into sticker (alpha over 0.5 inside the sticker zone) or background and writes its own coordinate into an `RGBA16UI` texture, `.xy` for sticker seeds and `.zw` for background seeds. Seven jump passes (32, 16, 8, 4, 2, 1, 1) carry the nearest seed of each kind to every texel, through two integer framebuffers. The flood runs once per upload, not per frame. The sticker shader reads the seeds of the four texels around each pixel for a smooth distance to the outline, adds a 9 to 12 px border, turns the distance into a pillow height and takes the normal from central differences of the distance. Puffy lights it with Blinn-Phong under a point light that follows the pointer. Outline draws the border flat with a cut line, Comic screens the colours into CMY dots with solid black and an ink edge, and Shiny adds a tilt-driven rainbow foil, glare band and sparkles. The finish radios sit outside the sticker zone and are composited flat with `mix(bg, tex.rgb, tex.a)`, since the uploaded texture is straight alpha.

| Check | Result | Measured detail |
| --- | --- | --- |
| Upload and flood | Pass | Fixture texture `630x395`, seed field `240x150` `RGBA16UI`, framebuffer `0x8cd5` (complete), 8 passes, `gl.getError()=0` |
| DPR-scaled buffer | Pass | `924x1202` for `352x458` CSS px at DPR `2.625` (`1.11 MP`); card texture `924x1202`; seed field `352x458`. At `1280x900`: `518x458` (`0.24 MP`), field `518x458` |
| Jump-flood accuracy | Pass | `23536` outside and `5684` inside texels within 50 px of a `100x60` box: max error `0.21 px`, mean `0.037 px`, `0` with no seed. Seed, 7 jumps and readback of a `240x160` field: `53.5` and `84.7 ms` in two SwiftShader runs, `3.8 ms` without the SwiftShader flags |
| Puffy border and lighting | Pass | Light at top left. Border luma 5 px outside each edge: left `229`, top `217`, right `107`, bottom `132`; backdrop `57`; highlight peak `255` |
| Four distinct finishes | Pass | Outline left/right border luma gap `0.0`; luma spread along a row inside a blue box: Puffy `45`, Comic `237`; border chroma: Outline `4.0`, Shiny `61.8` |
| Pointer moves light and foil | Pass | Light left: border L `244`, R `97`; light right: L `101`, R `241`. Shiny tilt `(-0.5, -0.5)` to `(0.5, 0.5)` changed `114` of `114` border pixels by more than 60 |
| Live controls | Pass | Clicking the Comic radio drew a frame in Comic; ticking the Like chip changed it to `♥ Liked` and raised uploads `2 -> 3` and floods `2 -> 3` |
| Hit testing | Pass | Card `458px` vs canvas `458px` (rect diff `0.00`); Shiny radio (bottom control) `dy=0.00px`, Stuck button `dy=0.06px`, Like checkbox `dy=0.06px`, all hit at their drawn centres. At `1280x900`: `0.00px`, `-0.30px`, `-0.30px` |
| Reduced-motion determinism | Pass | `0` of `910928` bytes differ between two Shiny frames with fixed light and tilt; `45538` bright foil pixels; `.motion-warn` shown and cleared |
| Canvas smoke check | Pass | `ps-canvas` `924x1202` (`1.11 MP`, `8.5 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, no horizontal overflow (`412/412`), `100.0%` drawn |

## Things that bit

- My first normals used the direction to the single nearest seed. Seeds sit on grid points, so on curved letters that direction snapped from one point to the next and the Puffy border showed fibrous radial streaks in the first screenshot. Central differences of the smooth four-texel distance, 2.2 px either side, removed them, at the cost of four more distance lookups per pixel inside the pillow band.
- ElementGL compiles one program. The seed and jump programs, their framebuffers and their own vertex array live on `stage.gl`, so the page still holds one context and `check:gfx` has nothing to allow. They are rebuilt in `onRestored`.
- `RGBA16UI` is colour-renderable in core WebGL 2, so the flood needs no `EXT_color_buffer_float`. The textures must use `NEAREST` filtering, and the one readback in the accuracy check uses `RGBA_INTEGER` with `UNSIGNED_INT`.
- A flood that starts at half the grid would take 9 jump passes at `352x458`. The border, pillow and shadow never reach past 64 px, so it starts at 32: 7 jumps, and texels further away keep the "no seed" value.
- Comic first used a paper white of `0.985, 0.98, 0.97`, which converts to 0.5 to 1.5% magenta and yellow and drew faint specks across the white border. Coverage under 3% now draws no dot.
- In the first hardware GPU screenshot at DPR 1 the Shiny foil washed out the gradient heading. I cut the foil on element pixels from `0.34` to `0.22` and kept `0.62` on the white border.
- The card is a direct child of `<canvas layoutsubtree>`, so it is placed with `left: 0; top: 0` and `--card-w`/`--card-h` copied from `canvas.clientWidth`/`clientHeight`, not `inset: 0`. The heading and the cat are rotated with CSS, but the probed controls are not, so the offset walk and the hit box agree.
- `/shared/learn.js` only shows the reduced-motion notice for pages in `/shared/pages.js`. Until the build adds this page, it mounts its own `.motion-warn` and removes it when `aside.motion-warn` appears or motion is allowed. It reads `MediaQueryList.matches` once, then follows the `change` event and a 150 ms poll.

## Not verified

- Physical touch, the deviceorientation tilt and GPU frame pacing on Chrome 159 for Android. Headless Chrome has no orientation sensor, so the tilt path has not run anywhere. Headless Canary on this Mac without the SwiftShader flags (the hardware GPU) passed all 10 checks with the same pixel numbers, and its screenshots of all four finishes show no streaks.
- The automated scroll jank budget (`npm run check:jank` needs Playwright, which is not installed here).
- GPU time of the flood on its own. The times above include a full readback.
- The 2D `drawElementImage()` fallback, which only runs where WebGL 2 `texElementSubImage2D()` is missing, and which draws a white glow instead of the distance field.

## For the index

- WebGL and ElementGL: Chrome Canary `161.0.8200.0` (2026-12-04): a jump flood in two `RGBA16UI` framebuffers on the ElementGL context, run once per `texElementSubImage2D()` upload, matched the exact distance to a box within `0.21 px` (mean `0.037 px`) over `29220` texels, and turned a live button, label chip, SVG `<img>` and heading into lit Puffy, Outline, Comic and Shiny stickers. The bottom radio, the button and the chip checkbox hit at their drawn centres within `0.06 px` at `412x915` and `0.30 px` at `1280x900`.
- Graphics: normals taken from the direction to one nearest jump-flood seed draw radial streaks on curved edges; central differences of a four-texel distance remove them.
