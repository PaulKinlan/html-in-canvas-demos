# Christmas shop windows (`/shop-windows/`)

Added 2026-12-23. A street of four shop windows in one canvas and one WebGL context, each a box 260 px deep with form controls as its moving figures.

Measured in the test browser, headless Chromium 159.0.8154.112 with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can `drawable` elements be nested in sections, lists, fieldsets and a `details` element, and still have their own texture and hit box? | Yes, in WebGL. Each was uploaded and pressed on its own |
| Does a repaint in one window name anything in the others? | No. With three drawables in two sections, ticking the checkbox named 1 element (live check) |
| What does each window upload in 3 seconds? | Pond 97 pictures in 97 frames (its slider moves every frame), railway 0 in 90, band 12 in 96, jack-in-the-box at rest 0 in 90. The windows out of sight uploaded nothing |
| Is a background picture on a slider's thumb in the slider's picture? | Yes, at the thumb: 0 pixels in the left half and 1,782 in the right with the value at its top (live check) |
| Can the content of a closed `details` be drawn? | No. 3,200 pixels open, 0 closed, and the draw threw `InvalidStateError` (live check) |
| Does a drag that starts on a wagon press it? | No, with a mouse: once the canvas captures the pointer the click goes to the canvas. A tap on the same wagon took it off the train |
| Does the keyboard reach windows out of sight? | Yes. Tab went through 16 controls in order and the street walked to each window. The page didn't scroll |

## Things that bit

- A deep window's back wall shows through the opening of the shop next door when the canvas is wide. Each inside is drawn with a scissor rectangle over its own opening.
- The first version kept the pond running from the next window, because the edge of its shop front was still on screen. A window runs now only while some of its glass can be seen.
- A new `drawable` element may have no picture in the frame it's added in. The page tries again in the next one.

## Not verified

- Speed on a phone. The page sends `shop-windows-perf` after 3 seconds.
- Any of the sounds by ear. Rendered offline, one at a time, none of them clips (the loudest peaks at 0.74).
- Screen readers. The clockwork moves the skater's slider by script, and stops while the slider has focus.

## For the index

- Painting: `changedElements` names a nested `drawable` element itself, not its section or list. Moving it with a new matrix raises no upload.
- Painting: the content of a closed `details` element has no picture (`InvalidStateError`).
- Styling: a `::-webkit-slider-thumb` with a background picture is drawn with its slider, so a piece of the slider's picture can be used as a figure.
