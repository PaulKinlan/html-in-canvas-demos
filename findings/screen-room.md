# A real screen in a real room (`/screen-room/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL, 412 by 900), with the checks in a hidden copy of the page. Idea 39 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

A small web page on a curved monitor in a dark room. The page is the room's main light: each lit material samples the page texture at a coarse mip level (a 3 by 3 grid of average colours) and adds each cell as an area light. The page is reflected in the window by a mirrored mesh that shares its texture, and leaning in shows RGB subpixel stripes.

| Question | Result | Detail |
| --- | --- | --- |
| Does the room's light follow the page, with no readback? | yes (measured) | Light to dark mode: desk 198 → 48, keyboard 84 → 6 (mean RGB). |
| Does it take the page's colour? | yes (measured) | Desk rgb(108,31,21) with the red track, rgb(46,50,40) with the blue one. |
| Is a tap on the curved panel hit where drawn? | yes (measured) | Centre of a button at u = 0.65 hit that button (`hit: 'mesh'`). |
| Does a mesh that shares the texture take input? | no (measured) | The reflection's centre reached the canvas. |
| Can an element be uploaded into `RGBA16F`? | no (measured) | `texElementSubImage2D()` into `texStorage2D(RGBA16F)` gives `INVALID_OPERATION` (0x502). Only the 5-argument form exists; passing a format and type throws a `TypeError`. `SRGB8_ALPHA8` works. |
| Does a CSS colour brighter than white reach the GPU above 1.0? | no (measured) | Follows from the row above: `color(srgb-linear 4 0.5 0.2)` can only arrive as 8-bit. |

## Things that bit

- The area-light term includes the screen's own facing (`dot(N_screen, -L)`), so the wall behind the monitor gets nothing. A check that read the wall saw no change; it reads the keyboard now.
- With the room lit only by the screen it was black on first try. A blue hemisphere light at 1.1 and exposure 1.3 keep the room readable while the screen still dominates.
- The window was invisible on a 412 px wide screen from the default viewpoint, so the reflection check turns the camera towards it first.

## Not verified

- Frame rate on the phone, and whether its GPU samples the coarse mip levels in the same way (the colour of the room light depends on it).
- An HDR route: `drawElementImage()` into a 2D canvas with a float16 backing store (as on `/hdr-glow/`), then uploading that canvas as a texture, might keep values above 1.0. Not tried here.

## For the index

- 3D (`/screen-room/`): a drawn element's mipmaps work as a cheap area light for a room, no readback. `texElementSubImage2D()` into `RGBA16F` fails with `INVALID_OPERATION` and has no format/type overload (C159).

## API requests

- A way to upload an element into a half-float texture (`texElementSubImage2D` with format and type, or into `RGBA16F` storage), so HDR colours in the page can light a scene.
