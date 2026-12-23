# A platformer on the page's own lines (`/line-runner/`)

Measured in headless Chromium 159.0.8154.112 (software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Does a `Range` over text inside a drawable canvas give one client rect per line box? | yes | Live check: a sentence in a 120 px box gives 3 rects on 3 lines. |
| Do a child's client rects stay at its layout box after the canvas draws it somewhere else? | no, they follow the draw | Live check: an element 100 px wide drawn at twice its size at 60, 30 reports `getBoundingClientRect()` at 60, 30 and 200 wide, and a `Range` over its text is scaled the same way. `offsetWidth` stays 100. The game divides by `rect.width / offsetWidth` to get back to layout units. A rotated draw would need the inverse matrix. |
| Does typed text have new rects before the next frame? | yes | Live check: adding words to an editable span and measuring in the same task gives the new width (36 px to 150 px). The next `paint` event names the drawable element in `changedElements`. |
| Does a script `click()` on a drawn button change its picture? | yes | Live check: `aria-pressed` toggles and the next paint event names the drawable parent. Landing on the switch and hitting it from below both use this. |
| Does `visibility: hidden` text have rects? | yes | Live check: 1 rect, 109 px wide. The game skips text whose computed visibility isn't `visible`, which is how the bridge appears. |
| Is an `<input>` with `writing-mode: vertical-lr` drawn tall, and does it take a tap? | yes | Live check: 30 by 92, `elementFromPoint` at its middle returns the input. It's the door. |
| How long does measuring the whole level take? | 0.19 ms | Live check, 40 runs over 20 ledges and 4 boxes. |
| Do paint events name the article while the runner moves and nothing in the page changes? | no | 122 paint events in 2 s of running, none with `changedElements`, so the ledges were measured 0 times. They are measured again only when the page's picture changed. |
| Can the level be finished? | yes | A script in the test browser played it: walk, jump, type into the short line, bump the switch, cross the bridge, ride the link, type the code into the door, land on Finish. 26 s. |

## Things that bit

- `.row` is a class in `shared/style.css` (`flex-wrap: wrap`), so my first rows wrapped. The level uses `.band`.
- Whitespace-only text nodes between a `<mark>` and the next word are real spaces on the line. Skipping them left 9 px holes that the runner fell through. Every ledge also gets 4 px of grace at each end, so a gap between two flex items doesn't swallow him.
- A justified flex item with `min-width: 0` lets its text overflow under the next item, so the rect of "so close" first ran under the door and left a gap at the finish button.
- A text input in the doorway leaves a 30 px hole in the floor when it opens. The doorway gets a ledge of its own at the height of the line beside it.
- The first layout put the step under the "Ink" line so close to the far side of the gap that you could jump to it without typing. The ledges have to be placed so that the only routes are the ones the controls open.
- `overflow: hidden` on the level didn't stop a long typed line scrolling it sideways: the caret scrolls a hidden-overflow box. It's `overflow: clip` now, the line stops at 48 characters, and a scroll on the level is put back to 0. (Found by another thread with emulated touch.)
- Enter (Go on a phone keyboard) in the door input submitted the form through Finish. Enter in the door now closes the keyboard instead.
- Walking onto a link from the word next to it is not a landing. The spring is checked every step the runner stands on a link, not only on landing.

## Not verified

- Touch on the three pad buttons with real fingers, and holding one while tapping another.
- The on-screen keyboard: typing into the short line and the door on the phone, and what the keyboard does to the canvas size while it's open.
- A real gamepad (the `gamepadconnected` path).
- Frame rate on the phone. The page sends a `line-runner-perf` report after 4 s of play with paints a second and the average time to measure the level.
- Fonts: the level was laid out with the container's fonts. On Android the lines are Roboto and their ends move. The gaps are wide enough that I expect the same routes, but that is not verified.

## For the index

- Client rects of a drawable canvas child (`getBoundingClientRect()` and `Range.getClientRects()`) follow the transform the canvas drew it with; `offsetWidth` does not (Chromium 159).
- A `paint` event names the drawable child only when its picture changed. Drawing it again every frame does not (Chromium 159).
