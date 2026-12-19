# Hold to flip a coin into the tip button (`/tip-coin/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is Flip to tip by Jhey Tompkins (jhey.dev). The coins, the slot, the meter rules and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A button drawn at 4% of its height, edge-on | takes a tap on its line | Live check. Nothing 6 px above it. |
| A button drawn under `scale(1, -0.6)` and `rotate(25deg)` | keeps its hit box on the drawn ellipse | Live check. |
| `<meter low high optimum>` in a canvas | keeps its band colours | Live check: rgb(255,185,0) at 0.2, rgb(16,124,16) at 0.7. |
| Flicks at charges 0.3 to 1 | 0.55 to 0.8 land in the slot | Scripted, in the test browser. 0.45 is short, 0.9 is long. |
| Paint rate during a flick | 61 a second | Longest gap 17 ms, test browser. |
| Keyboard | works | Space or Enter held charges, release flicks. A click with `detail` 0 flicks at 0.68. |
| No API | plain HTML | A click adds £1. |
| `node tools/draw-size/audit.mjs` | 0 calls with no size |  |
| `npm run check:jank -- /tip-coin/` | passes | cls 0, scroll 0, focus moves 0, 4.2 MB in canvases, 0 reads, no WebGL context. |

## Things that bit

- The slot was first inside the button's face, so the coin sank in front of the button. It's on the top edge now and a sinking coin is drawn before the button.
- With the coin sizes 50p below 0.4, 50p could never land. The coins are now picked inside the band that lands.

## Not verified

- Holding the button on the phone, with `touch-action: none` on the button only.
- How long a hold feels right on a phone (1.4 s to full).

## For the index

- A drawn element's hit box follows an edge-on (4% height) or mirrored draw exactly (Chromium 157).
- A native `<meter>` keeps its low, high and optimum colours when drawn in a canvas.
