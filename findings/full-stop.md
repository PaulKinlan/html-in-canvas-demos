# Pages inside full stops (`/full-stop/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Is text drawn by a 2D `drawElementImage()` at 30 times its size sharp? | yes | Live check: the edge of a 10 px "I" at 30x is 1 px wide. |
| Is a button in a page drawn at 0.4 of its size and turned 0.9 rad hit where it's drawn? | yes | Live check. |
| Tap on the full stop | goes in one page | Emulated touch on a 15 px stop. |
| Checkbox on the fourth page after travelling there | ticks | Emulated touch. |

## Things that bit

- Layout rounds the stop's box, so its CSS circle was slightly egg-shaped at 40x. The canvas fills a circle a little larger over it.
- Pages that aren't drawn keep the hit box of their last draw. They're parked.

## Not verified

- Pinching with two real fingers, and the smoothness of the zoom on the phone.

## For the index

- `drawElementImage()` in a 2D context is drawn afresh at the scale of the transform, up to at least 30x (Chromium 157).
