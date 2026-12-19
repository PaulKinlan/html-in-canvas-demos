# A hold-to-jump button that fills with hyperspace (`/warp-button/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Hyperspace Button by Jhey Tompkins (jhey.dev). The card, the effects and the code are mine.

| Question | Result | Notes |
|---|---|---|
| Copies of the drawn button, from `drawImage()` of the canvas in its own paint, drawn 3 times larger | take no hit | Live check: inside the copy hits the canvas, on the button hits the button. |
| A `<progress>` inside a button | is part of the button's picture | Live check: the bar's red read back from a copy. |
| A held mouse press for 1.9 s | charges, jumps, arrives at the next stop | Scripted run. |
| No API | plain card, holding does nothing |  |

## Things that bit

- With 'lighter' and the copy at full alpha, eight copies blew the label out to white. Alpha now runs from 0.3 to 0.65 with the charge.
- The halo drawn before the card was hidden by it. It's drawn after the card now, so it lights the card as well.

## Not verified

- Frame rate on the phone with 180 star lines, 14 arcs, 40 tunnel lines and 8 copies a frame.
- A long press on the phone holding the button rather than selecting text or opening a menu (`touch-action: none`, `user-select: none`, `contextmenu` prevented).
- Vibration on hold and jump.

## For the index

- A zoom blur of an element can be made from one `drawElementImage()` plus copies of the canvas with `drawImage()`. The copies have no hit box, so the element's input stays where its one draw put it.
