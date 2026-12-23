# The site as a museum (`/site-museum/`)

Idea 17 from the ambitious experiences list. Results measured in headless Chromium 159.0.8154 (software rendering) in the cloud container on 2026-12-23. Nothing here has been run on the phone yet.

## Questions and results

| Question | Result | How it was found |
|---|---|---|
| How many same-origin iframes can be drawn live in one scene? | All eleven, with no crash and no lost context. Not a limit: the page has no more than eleven. | "Measure on this device", 412 px wide, device scale 1 |
| Does handing a page to a still hold the memory down? | Yes. Renderer process: 205 MB with 1 live and 11 stills, 311 MB with 4 live, 577 MB with 11 live, 239 MB back at 1, 565 MB at 11 again, 177 MB back at 1. | Playwright script reading each process's PSS, device scale 2.625, one run |
| Where does the memory go? | Mostly into the pages. The GPU process went from 114 MB to 154 MB while the renderer went from 205 to 577. | Same run |
| What does the speed do? | 39, 40, 40, 37, 37 and 25 paints a second at 1, 2, 4, 6, 8 and 11 live. | "Measure on this device", device scale 1, one run |
| Does the estimate from canvas and texture sizes tell you the real cost? | No. It said 10 MB for 1 live and 24 MB for 11, at device scale 1. It counts only canvases and textures, not the documents and scripts. | Compared with the rows above. The two runs were at different device scales. |
| Does a press reach a page up close? | Yes. The iframe's box was 320 by 430 at the drawn place, the same as its layout size. A click on the clock page moved its hand. | Playwright script, measured |
| Does it work from a keyboard? | Enter on a label walked up and moved focus to "Step back". Going back with Shift+Tab reached the page in the frame. Escape stepped back. | Playwright script, measured |

## How it's put together

- One ElementGL context. The room is one rectangle and the shader intersects a ray with a box.
- A pool of iframes, one by default. A picture with no still gets one first, and after that the nearest pictures do. `location.replace()` fills them.
- Each still is 320 by 440 with mipmaps: `blitFramebuffer()` from the iframe's texture, then `generateMipmap()`. No readback.
- The brush strokes are 18 cells for each pixel, coloured from the still. They're skipped once the running page has taken over.

## Things that bit

- The pictures are drawn twice (once under the floor), and the fade to the running page was being reset by the mirrored one, so the paint never cleared.
- Labels were selected as text by a sideways drag. The canvas has `user-select: none`.
- Making a focused label inert drops focus to the body, so focus is moved first.

## Not verified

- The phone: how many pages it holds, the speed of the brush strokes during the walk up, touch scroll inside a picture, TalkBack. The page sends `museum-live` and `museum-perf` reports.

## For the index

- Frames: eleven same-origin iframes drawn live in one WebGL canvas cost about 370 MB more in the renderer than one iframe and ten stills. measured, C159, `/site-museum/`. (Frames)
