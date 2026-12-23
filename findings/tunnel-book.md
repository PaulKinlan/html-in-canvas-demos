# Tunnel book (`/tunnel-book/`)

Measured in the test browser, headless Chromium 159.0.8154.112 with SwiftShader, at 412 px wide and device scale 2.625, on 2026-12-23. Not run on my phone yet.

Five cards of a garden party reply, one fieldset each, joined by paper bellows and drawn by `lib/paper-stage.js`. The hole in each card is the box round the fieldsets on the cards behind it, taken from `offsetLeft`, `offsetTop`, `offsetWidth` and `offsetHeight`, with a leafy edge, written as a `clip-path`.

## Results

| Question | Result | How it was measured |
|---|---|---|
| Can a clip path taken from one element's layout cut a window in another? | Yes (measured) | Every card lines up, so a fieldset's offsets on one card are the same place on every other. Live check 2 checks no hole covers its own card's fieldset. |
| Does it stay right after an edit reflows the element it was taken from? | Yes, with a `ResizeObserver` (measured) | The note is a `textarea` with `field-sizing: content`. Typing a long note grew its fieldset, the observer cut the four holes again, the cards' pictures changed and went up to the GPU again. Live check 1 does it on a 2D canvas: below the old hole a press found the front card, after the box grew it found the box. |
| Can fields three cards back be used through the holes? | Yes (measured) | CDP touch taps on a checkbox (card 3), a radio button (card 4) and the note (card 5), then typing, with the camera straight on and at 16 degrees. All landed. |
| Do the bellows behave like paper? | Yes (measured, arithmetic) | Two 44 px panels a side per gap, hinged at the card edges and to each other. Live check 3: the panels are 44 px long at every spread, to 1e-14 px. |
| Page check | passes | `npm run check:jank -- /tunnel-book/`: one WebGL context, 26.4 MB of canvas. |

## Things that bit

- Fieldsets have padding and a border by default, so `offsetWidth` was 16 px wider than the width in the style, and the right-hand fieldset ran off the card. `box-sizing: border-box` on the fieldsets fixed it.
- An element with the id `open` collides with `window.open` in page scripts and test scripts. The pull tab is `#pull`.
- The first rule for keeping a hole off its own card's fieldset picked the side by comparing widths and chose wrong. It now tries cutting each side and keeps the biggest hole.
- Light from low at the side threw a hard dark bar from the left edge of every hole. The light now comes from higher and more in front, and the shadows of cards further forward are softer and fainter (alpha 0.3 divided by the distance in cards). The book starts turned 10 degrees so the depth shows before it's touched.

## Not verified

- Tilting by `deviceorientation` (no sensor in the test browser).
- Frame rate on my phone. The page sends one `tunnel-book-perf` report.
- `field-sizing: content` on Chrome for Android. Without it the note stays one size and the holes don't move.

## For the index

- Hit testing: a `clip-path` hole made from another element's layout and recut from a `ResizeObserver` takes presses in its new area at once (measured, headless C159, `/tunnel-book/`).
