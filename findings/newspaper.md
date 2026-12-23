# A newspaper that folds (`/newspaper/`)

Idea 34 ("Living newspaper") of the "Ambitious HTML-in-canvas experiences" list. Measured in Chromium 157 (headless shell, software rendering, 412 px wide, touch through CDP) on 2026-12-23. One speed report came from a phone (below).

| Question | Result | Notes |
|---|---|---|
| Does a playing video keep arriving while the paper bends? | yes | A `<video>` in a drawable story raises a `paint` event per frame with no `requestPaint()`. Live check: 36 events named the figure in 1.5 s for a 24 frame a second clip drawn through a skewed transform. |
| Does a focused input survive a fold? | yes | Tap a crossword square, type three letters, fold the paper in half and keep typing: all eight letters arrived, focus stayed on the square throughout. No story is made inert when it's folded away. |
| Can a story cut by a fold be pressed only on its showing half? | yes | `clip-path: inset()` on the drawable element clips its hit region as well as its picture. Live check: a press on the clipped half lands on the canvas. |
| Is only the changed story uploaded? | yes | Live check: changing the clock's text names only the clock's element in `changedElements`. |
| Does focusing a crossword square scroll the page? | not once every story is laid out at the canvas's top left | The stories were first in normal flow, so the crossword's layout box sat below the canvas's box. They're all `position: absolute` at 0, 0 now. |

## How it's built

- The sheet is a 90 by 120 grid of 8 px squares. The vertex shader rolls everything past a fold line round a 7 px radius and carries it on at the fold's angle. The second fold turns round the back of the first fold's stack, so both layers go behind and stay in order.
- The fragment shader samples each of the eight stories at its rectangle on the sheet and draws page two on the back from blocks, with 8% of the front showing through.
- Hit boxes are placed only when the paper and the camera are still. While either moves, every story's hit box is sent far away.

## Things that bit

- A CSS animation in a story (a spinning snowflake) repainted that story every frame, so the whole sheet was drawn 60 times a second. It's gone: the video alone sets the frame rate now.
- GLSL ES 3.00 can't index an array of samplers with a loop counter. The eight lookups are written out by the page's script.

## Not verified

- How it reads and handles on the phone. Speed is measured: a `newspaper-perf` report from Android Chrome 161 on the preview, 23 December, said 60 paints a second while folding, with a 1248 by 1800 canvas.
- Hardware video decoding into the texture on Android.

## For the index

- A fold can cross a playing video and a focused input: the video keeps sending frames and focus stays (Chromium 157).
- `clip-path` on a drawable element clips its hit region (Chromium 157).

## Open ideas

- Drag a corner to fold, with the crease following the finger, instead of a button.
- Pages two and three as real elements on the back, so turning the sheet over shows live content too.

## Fixed after review (23 December)

- The poll's `.bar` rule also matched the site menu's `<div class="bar">` and squashed it into a red block. The poll bars are `.vote-bar` now.
- Backspace in an empty crossword square did nothing, because a letter had already moved focus on. It now goes back one square and clears it.
