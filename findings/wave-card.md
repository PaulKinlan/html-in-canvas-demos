# A card carried to its next state by a wave (`/wave-card/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 2.625 and 2, 1280 px at scale 1, mouse, touch emulation and keyboard) on 2026-12-14. Not yet run on the phone.

The page comes from the weekly search for interface work (`docs/ui-watch/2026-12-14.md`). The idea is Distortion Waves in light mode by Jakub Antalik, and the page links to it. The code and the copy are mine. `/swipe-to-send/` already uses the wave of his first Distortion Waves post in WebGL. This page is 2D and asks about input while two states are on screen.

| Question | Result | Notes |
|---|---|---|
| Old state whole, new state clipped to a circle: who takes a press where only the old one shows? | the new one | Live check. A clip cuts the picture, not the hit box. |
| The state under the point drawn again last with `globalAlpha` 0 | takes the press | Live check. One element owns the whole box, so the page chooses by pointer position. |
| An alpha-0 draw from a script task, outside the paint event | moves the hit box | Live check. Used on `pointermove` and `pointerdown` in the capture phase. |
| Mouse press outside the ring during the wave | reaches the old state | Decline, not Undo under it. |
| First touch tap outside the ring, with only the paint-time choice | reaches the new state | Touch emulation: Undo got the tap meant for Decline. No hover, so nothing moved the hit box first. |
| No pointer: draw last the state that covers more of the card | right at 250 ms and 450 ms | Touch emulation. |
| A wrong guess: click on the hidden card's button, sent on by script to the button shown at the press point | works | Touch emulation, once. No `:active` on the button sent to. A report is sent each time. |
| A scaled and skewed draw keeps the hit box on the picture | works | Live check. |
| Eight `drawImage()` rings from a copy with `ctx.filter` | 0.17 ms a paint | Live check, scale 2.625. |
| Paint rate during the wave | 60 to 61 a second | Longest gap 17 to 22 ms. Three `drawElementImage()` calls a paint. |
| Keyboard | works | Enter on Pay runs the wave from the button's middle. Focus goes to Undo after it. |
| Reduced motion | one paint | No tilt, no ring. |
| No API | plain HTML | The buttons swap which card is `inert`. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus moves 0, 6.3 MB in canvases, 0 reads, no WebGL context. |
| `node tools/draw-size/audit.mjs /wave-card/` | 0 calls with no size | |

## Things that bit

- A touch fires `pointerleave` before its `click`, so a pointer position cleared on `pointerleave` is gone when the click handler runs. The page keeps the `pointerdown` position.
- Without the API, `toPlain()` moves the cards out of the canvas, so a click listener on the canvas hears nothing. The page listens on the box that replaces it.
- The first wave lasted 0.7 s with a cubic ease, and the ring covered the card in about 250 ms, too fast to see the band or to press anything outside it. It's 1.1 s with a quadratic ease now.

## Not verified

- Any of it on a phone, above all the first-tap case. The status line and the `wave-card` reports have the paint rate and each click that was sent on (`npm run reports -- --page /wave-card/`).
- How a screen reader announces the change. The `<output role="status">` says what happened, and the old card becomes `inert`.

## Open ideas

- Send a touch to the right state without the script click: draw both states last in turn on `pointerdown` and check `elementFromPoint()`, or give each state a hit box cut to its region with a source-rectangle draw (`/captions/` found that a source-rectangle draw moves the whole hit box, so a ring can't be cut that way, but a half could).
- The same wave in `ElementGL`, as a displacement instead of eight scaled rings.

## For the index

- Two states drawn full size under clips: the one drawn last takes every press. An alpha-0 draw of the state under the pointer, in the paint and on `pointermove` and `pointerdown`, fixes it for a mouse. A first touch has no hover and goes to whatever the last paint drew last (Chromium 157, touch emulation).
- A touch fires `pointerleave` before `click`.
