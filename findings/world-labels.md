# Labels pinned to a moving video (`/world-labels/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL, 412 by 900, the canvas 412 by 309), with the checks in a hidden copy of the page. Idea 42 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

Six HTML labels ride on things in an eight-second street clip. The clip stands in for world-model output: it is rendered from `tools/world-labels/scene.html` by `node tools/world-labels/make-clip.mjs`, which also writes `truth.json`, the position of every labelled thing in every frame. A template tracker runs on the GPU in one three.js WebGL context: for each new video frame (`requestVideoFrameCallback()`, uploaded as a `VideoFrame`) a fragment shader compares each thing's 15 by 15 patch (samples 2 px apart, weighted to the middle) with the video at 625 offsets, coarse every 2 px up to 24 px from the predicted place, then fine every pixel. Positions and the last move stay in a 6 by 2 texture. The label cards are `/lib/html3d.js` surfaces whose vertex shader reads that texture, so drawing never waits for the CPU. The hit boxes follow meshes that move only when the page reads the texture back, which it does in a `pointerdown` listener that runs before the press is placed.

| Question | Result | Detail |
| --- | --- | --- |
| Does the GPU tracker stay on things that stand still? | yes (measured) | Median error from the truth over 2 s: bicycle 2.5, cat 1.7, lamp 0.2 video pixels (640 wide). |
| Does it stay on the cyclist and the flower stall? | no (measured) | Cyclist lost (median 291 px): it locks on the yellow lamp head as the yellow-coated rider passes the post. The stall slips along its row of look-alike flowers and when the cyclist crosses in front (median 40 px). |
| How far behind do hit boxes fall with no read? | measured | After 1 s: 111 px on average, worst 203 px, in canvas CSS pixels (this includes the lost cyclist). |
| Does a read at the press put the hit box under the drawn label? | yes (measured) | After a second of drift, a read then `elementFromPoint()` at each drawn card's centre: 4 of 4 hit. A real touch tap on the lamp label with Playwright's touchscreen landed with the read at `pointerdown`, and missed with reads turned off. |
| How long does the read take? | measured | Median 3.0 ms, worst 14.1 ms for the 6 by 2 texture (`readRenderTargetPixels`), on the software renderer. |

## Things that bit

- `renderer.render()` into the patch atlas cleared the whole atlas each time a label started, so every other patch went black. `autoClear` is off for the tracker's passes.
- `renderer.setViewport()` changes the screen's viewport even while a target is bound, so the picture shrank to the corner. A target's own `viewport` is the one to set.
- `new THREE.Texture(video)` was sized from the video element's `width` attribute, which was 0, and every upload failed. The element now has `width` and `height`.
- The leader lines and dots were separate meshes whose winding came out backwards after the y flip, so they were culled. One quad per label now draws the card, the leader and the dot.
- Tracking in linear colour made the dark patches nearly flat. The tracker compares the video's own sRGB values.
- An unweighted 29 px patch followed the background behind the thin cyclist. Weighting the middle fixed the cat and the bike, not the cyclist.
- Paul, 23 Dec on a desktop browser: the page "gets blurry". Two causes. The clip was 640 by 360, stretched about three times to fill a 926 px wide canvas at device scale 2, and its encode had been softened on purpose. And the label cards were placed at fractional device pixels as they moved, so every texel of the card spread over two pixels. The clip is now rendered at 1280 by 720 (`?scale=2` in `scene.html`; `truth.json` still counts in 640 by 360 and came out byte for byte the same), with less blur, at 3,000 kbit/s (3.2 MB, was 1.5 MB). The label shader puts each card's corner on a whole device pixel, using the canvas's own backing scale. The tracker samples the video in 640-wide coordinates, so it reads the sharper clip unchanged: at 412 px the cyclist was 9.7 px off (median) instead of lost, and still lost at 1000 px, so that check still fails as expected.
- Seeking a paused video in headless Chromium to a frame between keyframes gave the keyframe's picture, so an offline frame-by-frame test was useless. The checks use real playback.

## Not verified

- Anything on the phone: the frame rate, whether the tracker keeps up at 30 frames a second, whether `readRenderTargetPixels` at `pointerdown` stays under a frame, and whether a finger's press lands after the read.
- A real world-model clip. The labels' starting points come from `truth.json`; a real clip would need a detector or a person to place them.

## For the index

- 3D/video (`/world-labels/`): labels moved by a GPU tracker can be drawn with no readback; their hit boxes need CPU numbers. Reading a 6 by 2 position texture in a capturing `pointerdown` listener moves the hit boxes before the press is placed, and the press lands (C159, headless, touch emulation).

## Open ideas

- Let the press read only the label under the finger, and show the hit boxes catching up.
- Track with a learned feature in place of raw pixels, so the cyclist and the flowers hold.
