# Live signs in a splat street (`/splat-street/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL), at 1000 by 800 and at 412 by 900 with touch emulation, with the checks in a hidden copy of the page. Idea 37 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

A street of Gaussian splats (621,381 at desktop size, 357,564 on a screen under 600 px; 167,896 and 111,159 before 23 Dec) is drawn by Spark 2.4.0 (MIT, from jsDelivr) through the page's one three.js r187 WebGL renderer. Eight live HTML elements (two shop fascias, a bakery chalkboard with Add buttons, a hanging café sign, a street plaque, a gig poster, a bus timetable that works out its times from the clock, a noticeboard form) are `/lib/html3d.js` surfaces on planes in the same scene. Spark draws splats after opaque meshes, testing depth without writing it, so a sign hides the splats behind it and the lamp posts and trees in front of it are drawn over it. `HTMLSurfaces` raycasts the scene at the pointer, and `SplatMesh` answers raycasts by testing splats as ellipsoids, so a press where a splat is nearer than a sign reaches the canvas.

The splat is made in the page (`street.js`): the surfaces of a street sampled into small flat splats, with a low sun, sky light and cast shadows baked into the colour. Shadows come from a ray towards the sun from every splat, tested against the left-hand roofs, the lamp posts, the tree crowns, the awnings and the signs. It has brick and stucco facades with recessed sash windows, stone sills and lintels, window boxes, lit shop windows (loaves, books, a café), cornices, slate roofs and chimneys, paving and kerbs, a quay and the sea with the sun on it, lights strung across the street, benches, planters, café tables, a bicycle and six people. It's built as two `SplatMesh`es: 'occluders' (lamp posts, trees, awnings, furniture, people) and 'scenery' (road, facades, sea, lights), with `scenery.raycast` turned off, because nothing in the scenery can stand in front of a sign. I had no captured street whose licence allowed publishing; a generated one has no licence question and no download. `?splat=<url>` loads any `.spz`, `.ply`, `.splat` or `.sog` file in its place (the sign positions in `SIGNS` would need to move to match).

| Question | Result | Detail |
| --- | --- | --- |
| Does a press on the part of a sign behind a lamp post miss it, and a press elsewhere reach it? | yes (measured) | 75 presses over the bakery sign with a splat lamp post in front, pointer set first: 5 of 5 where a splat was nearer reached the canvas, 70 of 70 elsewhere reached the sign. Same at 412 px, and the same again on the rebuilt street. |
| Is what's drawn the same as what's pressed? | yes (measured) | At those points the picture was the dark lamp post (mean 29 of 255; 18 on the rebuilt street) where splats were nearer, and the cream sign (196; 182) elsewhere. |
| And a tree in front of a poster? | yes (measured) | From 10 m down the street: 27 of 27 covered presses reached the canvas, 48 of 48 shown presses reached the poster (30 and 45 at 412 px). Rebuilt street, with a crown made of clumps and a low clump towards the road: 45 and 30 (39 and 36 at 412 px). Without the low clump, a change elsewhere in the street that moved the random numbers left 0 covered: the crown only just reached the poster. |
| Can every sign be seen from where "Go to" puts you? | yes, after a fix (measured) | 75 presses over each of the eight signs from its "Go to" view: all 75 in front of every splat for each, and every one reached its sign (412 px, 23 Dec). Before the fix the café sign had 17 of 75. |
| How quickly does an edit show? | measured | Closing the bakery: the sign was uploaded in the second frame after the click. The paint event follows the frame's animation callbacks, so the new picture is drawn in the frame after the change. |
| How long does a raycast against every splat take? | measured, software only | Median 14.1 ms for 167,896 splats, 9.4 ms for 111,159. `HTMLSurfaces` makes one on every pointer move and press. On the rebuilt street only the occluders are raycast: 9.2 ms for 105,671 of 621,381 at desktop size; after the last changes, 4.7 ms for 55,377 of 335,789 at 412 px. With all 150,343 occluders of a first draft it was 16.4 ms. |
| Memory | measured | Canvases 3.8 MB (guard's estimate) plus 4.0 MB for the packed splats: 7.8 MB at desktop size, 3.4 MB at 412 px. Rebuilt street: 14.3 MB (10.0 MB of splats) at desktop size, 11.9 MB at 412 px. Spark's sort buffers are not counted. |
| Building the splats | measured | 143 ms to generate and pack 167,896 splats; about 510 ms for the 621,381 of the rebuilt street, shadow rays included. |

## Things that bit

- Signs flush with the facade were speckled with wall splats: seen at an angle, splats beside the sign whose centres are nearer the camera cover it. The signs stand 20 to 25 cm proud of the wall.
- In the hidden copy of the page, the first raycasts after the splats were ready met no splats at all, so presses went through the lamp posts. In the visible page it was about 20 ms. The checks now wait until a ray down the street hits a splat. A press in that window on a real page would reach a sign behind a lamp post.
- I first put the poster inside the tree's crown, so leaves were in front of it from everywhere.
- Moving the camera and reading pixels straight away showed the old sort order: Spark sorts in a worker. The checks wait four frames after moving.
- A tap on a sign from up the street walks to it instead of pressing it, so a script's `click()` on a sign's button is swallowed unless you're standing at that sign.

- Paul's verdict on the first street (fuzzy splats, flat light, bare facades) was that it needed to look far better. Most of the fuzz was splat size: each splat's scale was 0.72 of the spacing, so neighbours blurred into each other. The rebuild uses 0.62 of a finer spacing, with less jitter.
- Spark draws a splat's colour as given, with no conversion from linear, so the lighting is worked out in linear and converted to sRGB before `pushSplat()`.
- "Go to: Café sign" first put the camera at eye height straight in front of the hanging sign, which is under the café's awning with a lamp post 60 cm in front of the sign. The awning filled half the picture and only a sliver of the sign showed (found by touch testing at 412 px). From further out over the road the lamp post still crossed the sign. That view is now from above the awning, and a live check presses every sign from its "Go to" view. In touch review of the rebuilt street, a rod of the café sign's bracket and a hanging basket on the lamp post covered "Café": the rods now stop at the sign's top edge and that post has no basket.
- The resize test in `check:jank` found the canvas's size set again on every frame. three.js sizes the canvas with `Math.floor(width * pixelRatio)` and my check compared with `Math.round`, so with a pixel ratio of 1.5 and an odd width they never matched. The same comparison was in `/depth-photo/` and `/prompt-room/`, fixed there too.

## Not verified

- Anything on the phone: the frame rate with 357,564 splats (three times the first street's), the raycast time on every pointer move, and how big Spark's 2.8 MB module is to load there. If it's slow, the facades above the ground floor are the first place to take splats from.
- A real captured or generated splat (a phone scan or a Marble export) through `?splat=`.
- Lighting the signs properly. They're unlit; since 23 Dec each sign's material is tinted warm on the sunny side and cooler in the shade, and the street has their shadows on the wall behind them, but they're not shaded.

## For the index

- 3D/splats (`/splat-street/`): live HTML on planes inside a Gaussian splat scene (Spark 2.4.0, three.js r187, one WebGL context) is hidden by splats in front of it for the eye and for presses, because Spark tests depth against meshes and `SplatMesh` answers the scene raycast `HTMLSurfaces` makes. Presses and pixels agreed (C159, headless). Signs must stand off the facade, and right after loading the raycast can briefly miss every splat.

## Open ideas

- Light the signs from the splats around them, and add a reflection of the street in the shop windows.
- Read a sign's text into a splat: dissolve a sign into splats when it closes.
- Load a real street through `?splat=` and place the signs by tapping where they go.
