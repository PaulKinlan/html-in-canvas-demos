# A platformer on the page's own lines (`/line-runner/`)

Measured in headless Chromium 159.0.8154.112 (software rendering, 412 px wide) on 2026-12-23. Both the first version and this rework also ran on Paul's phone that day (Android, Chrome 161).

| Question | Result | Notes |
|---|---|---|
| Does a `Range` over text inside a drawable canvas give one client rect per line box? | yes | Live check: a sentence in a 120 px box gives 3 rects on 3 lines. |
| Do a child's client rects stay at its layout box after the canvas draws it somewhere else? | no, they follow the draw | Live check: an element 100 px wide drawn at twice its size at 60, 30 reports `getBoundingClientRect()` at 60, 30 and 200 wide, and a `Range` over its text is scaled the same way. `offsetWidth` stays 100. The game divides by `rect.width / offsetWidth` to get back to layout units. A rotated draw would need the inverse matrix. |
| Does typed text have new rects before the next frame? | yes | Live check: adding words to an editable span and measuring in the same task gives the new width (36 px to 150 px). The next `paint` event names the drawable element in `changedElements`. |
| Does a script `click()` on a drawn button change its picture? | yes | Live check: `aria-pressed` toggles and the next paint event names the drawable parent. Landing on the switch and hitting it from below both use this. |
| Does `visibility: hidden` text have rects? | yes | Live check: 1 rect, 109 px wide. The game skips text whose computed visibility isn't `visible`, which is how the bridge appears. |
| Is an `<input>` with `writing-mode: vertical-lr` drawn tall, and does it take a tap? | yes | Live check: 30 by 92, `elementFromPoint` at its middle returns the input. It's the door. |
| How long does measuring the whole level take? | 0.25 ms | Live check, 40 runs over 21 ledges and 3 boxes. On the phone (Android, Chrome 161, first version of the level) the average was 0.7 ms. |
| Do paint events name the article while the runner moves and nothing in the page changes? | no | 120 paint events in 2 s of running, none named it, so the ledges were measured 0 times. One change to the text: measured once. |
| Can a range's thumb be something to stand on? | yes | The thumb has no client rect, so its place is worked out from the value, the input's rect and the thumb width in the CSS. A touch drag on the drawn range moved it and the runner on it. |
| Can the level be finished by touch alone? | yes, by emulated touch | A script played it at 412 by 760 with CDP touch points on the pad (two fingers), the drawn text line, the drawn range and the door, and keyboard events for the typing: 26.5 s, twice. |
| Frame rate on the phone | 60 paints a second | `line-runner-perf` reports: 59.9 for the first version (canvas 1248 x 2122), 60.2 for this one (1248 x 1980, 0.8 ms to measure the level). No errors. |

## What the phone showed

Paul couldn't open the door in the first version. No error was reported, so these are causes read from the design, not measured: the hint was in a status line below the fold, a letter could be missed with no touch control to drop back down, and the door was 28 px of sideways text. Now every letter is on the only route, a down button drops through lines, the hint is drawn beside the runner, the door is 52 by 176 with upright letters and a tap near it counts, and it fills with the letters found so one is left to type.

## Things that bit

- `.row` is a class in `shared/style.css` (`flex-wrap: wrap`), so my first rows wrapped. The level uses `.band`.
- Whitespace-only text nodes between a `<mark>` and the next word are real spaces on the line. Skipping them left 9 px holes that the runner fell through. Every ledge also gets 5 px of grace at each end, so a gap between two flex items doesn't swallow him.
- A justified flex item with `min-width: 0` lets its text overflow under the next item, so the rect of "so close" first ran under the door and left a gap at the finish button.
- A text input in the doorway leaves a 30 px hole in the floor when it opens. The doorway gets a ledge of its own at the height of the line beside it.
- The first layout put the step under the "Ink" line so close to the far side of the gap that you could jump to it without typing. The ledges have to be placed so that the only routes are the ones the controls open.
- `overflow: hidden` on the level didn't stop a long typed line scrolling it sideways: the caret scrolls a hidden-overflow box. It's `overflow: clip` now, and the line stops at 24 characters. (Found by another thread with emulated touch.)
- Enter (Go on a phone keyboard) in the door input submitted the form through Finish. Enter in the door now closes the keyboard instead.
- Walking onto a link from the word next to it is not a landing. The spring is checked every step the runner stands on a link, not only on landing.

- Tapping a text input puts the caret where the tap was, so typing the last letter into the door gave `PAItN`. The caret is moved to the end on focus and click, and with the other four letters collected a T anywhere opens it.
- After a head bump the runner's head was level with the bottom of the button, and a rounding error in the scaled rects made that an overlap, which pushed him out sideways. The side test now ignores the top 1 px of him.
- Running over a 34 px gap between two words dropped him 5 px, below the next ledge. He steps up 9 px or less.
- The canvas height has to leave room for the site's sticky header as well as the buttons, or the buttons start below the fold.
- `Input.dispatchTouchEvent` with `touchEnd` lists the fingers being lifted, not the ones that stay.

## Not verified

- How it plays on the phone: real thumbs on the pad, sliding between left and right, vibration, the Full screen button.
- The on-screen keyboard: what it does to the page and the view while you type into the short line and the door.
- A real gamepad (the `gamepadconnected` path).
- Fonts: the level was laid out with the container's fonts. On Android the lines are Roboto and their ends move. I expect the same routes, but that is not verified.

## For the index

- Client rects of a drawable canvas child (`getBoundingClientRect()` and `Range.getClientRects()`) follow the transform the canvas drew it with; `offsetWidth` does not (Chromium 159).
- A `paint` event names the drawable child only when its picture changed. Drawing it again every frame does not (Chromium 159).
