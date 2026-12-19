# A balloon that is a button (`/balloon-button/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is Filament Rabbit Balloon by Fabio Azevedo, featured on Memorables on 18 December 2026. Mine is a round party balloon. The code is mine.

| Question | Result | Notes |
|---|---|---|
| An alpha-0 draw under a squash and a shear | hit box on the squashed shape | Live check. |
| Copy of a drawn button into a plain canvas in its paint event | has its pixels | Live check. |
| `aria-pressed` and label change | `paint` naming the button | Live check. The copy is taken again then. |
| 28 triangles from the copy a frame | works | One `drawElementImage()` a copy, 28 `drawImage()` calls a frame. |
| Drag, then click on the balloon | drag moves it, click toggles | A press that moves more than 8 px cancels the click. |
| No API | plain toggle button |  |
| `npm run check:jank -- /balloon-button/` | passes | cls 0, scroll 0, focus moves 0, 6.8 MB, no WebGL context. |

## Things that bit

- The first shape-keeping force divided the fit by the square root of its determinant, which keeps a stretch. A balloon tied at the bottom and lifted at the top grew tall and thin. The fit's rotation alone, from `atan2(b - c, a + d)`, fixed it.
- The first string pulled the knot down every frame and stretched the balloon. Now the string only limits how far the knot can go.

## Not verified

- How a drag feels on the phone, and whether a hard pull folds the ring (it can at the grabbed point in the test browser).

## For the index

- An affine fit of a soft body, drawn at alpha 0, is enough for a hit box that follows it (Chromium 157).
