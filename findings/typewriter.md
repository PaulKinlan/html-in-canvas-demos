# A textarea in a typewriter (`/typewriter/`)

Added 2026-12-23. A real `<textarea>` is the paper in a typewriter drawn by a 2D canvas. Each letter is drawn as its own piece of the textarea's picture, the carriage follows the caret, and the machine's 33 keys are `<button drawable>` elements.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at scale 1, 2 and 2.625.

| Question | Result |
|---|---|
| Can one character of a textarea be drawn as a separate piece? | Yes, with the source rectangle form of `drawElementImage()`. The cell comes from the text and the width of one letter, because the font is monospaced and wrapping is off |
| Does a tap still put the caret in the right place? | Yes. After the pieces the hit box is one letter wide. A whole draw inside an empty clip restores it. A tap on column 12 of the first line gave `selectionStart` 12 and moved the carriage there |
| Can the part behind the roller be kept from taking taps? | Yes. An empty drawable `<div>` drawn later with `globalAlpha = 0` takes them |
| Do undo, copy and selection work? | Yes. Undo works for typed text, for the machine's keys while the textarea has focus (`execCommand()`) and for a paste that was broken at the margin. `setRangeText()`, used when it has no focus, isn't added to the undo history |
| Does an IME work? | In the test browser, yes. Composing にほん and committing 日本 through the DevTools protocol drew both, and the carriage went to the measured width |
| Can the machine's keys type with the phone's keyboard closed? | Touch taps on the keys typed with focus still on `<body>`, so nothing asks for a keyboard |
| Cost of striking every letter every frame | About 600 draws a frame with 24 lines on the sheet. Striking a line once and copying it to a plain canvas brought a carriage move to 37 draws a frame |
| Margin | Typing past column 64 is cancelled in `beforeinput`. `insertCompositionText` can't be cancelled, so a composed word runs past and the line is broken at `compositionend` |
| Jank | `check:jank` passes (22 MB in all canvases, one GL context that is used once for each size and then retired) |

## The look

Redrawn on 2026-12-23 after Paul said it needed to look a lot better. `art.js` works out the body and the carriage as a relief in a fragment shader (rounded edges, 16 shadow steps, 16 occlusion samples, a reflected window), and copies the result to plain 2D canvases. The keys are still buttons with CSS gradients, drawn over it. All 33 keys answer a press where they're drawn.

## Things that bit

- The site's `button:hover` rule is more specific than a single class, so a key under the pointer lost its ring. It needed its own `:hover` rule.
- Ctrl+Z did nothing after `setRangeText()`.

## Not verified

- A phone: the on-screen keyboard, its composition events, speed, and whether the canvas stays in view above the keyboard.
- The sounds. The container has no audio.

## For the index

- Drawing elements: a monospaced textarea can be drawn one character at a time from source rectangles (measured, C157, `/typewriter/`).
- Input: a button that cancels `pointerdown` can type into an unfocused textarea with `setRangeText()`, with no undo entry (measured, C157, `/typewriter/`).
