# A heading in liquid silk (`/silk-type/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is Make it pop by Jhey Tompkins (jhey.dev). The shader, the palettes and the code are mine.

| Question | Result | Notes |
|---|---|---|
| Magenta text drawn in a canvas: its soft edge pixels with the alpha divided out | stay magenta | Live check: 2,010 magenta pixels, 366 of them soft edges, 111 neither magenta nor dark. |
| Text change in a drawn `contenteditable` heading | `paint` with the heading in `changedElements` | Live check. |
| `caretPositionFromPoint()` over the drawn "p" after `updateElementGeometry()` | offset 0 in "pop" | Live check. |
| Typing into the silk span | new letters are silk | Clicked the drawn word and typed "s". |
| Uploads | one per change | A caret blink is a change, so two a second while editing. |
| No WebGL or no API | plain HTML | The silk span gets a CSS gradient. |
| `npm run check:jank -- /silk-type/` | passes | cls 0, scroll 0, focus moves 0, 1 WebGL context, 6.7 MB. Long tasks 6.7 s in all under 4x CPU slowdown with software WebGL. |

## Things that bit

- The first glow used 24 samples at two distances and showed rings. 32 samples at two distances, spread over 16 directions, are smooth enough.

## Not verified

- Frame rate on the phone's GPU. The quad is the size of the heading, about 330 by 200 CSS px, with about 70 texture reads a pixel.
- Editing on a phone: the keyboard, selection handles over the drawn heading.

## For the index

- A colour in the HTML can be the mask for a shader effect: soft edges keep the hue once the alpha is divided out (Chromium 157).
- `caretPositionFromPoint()` finds text in a drawn element after `updateElementGeometry()`.
