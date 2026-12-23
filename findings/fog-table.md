# A map where the fog decides what you can press (`/fog-table/`)

Measured in headless Chromium 159.0.8154.112 (412 px wide) on 2026-12-23. The frame rate is also from the phone.

| Question | Result | Notes |
|---|---|---|
| Does painting over a drawn button stop taps? | no | Live check: covered completely, and `elementFromPoint()` still returns it. |
| Does `inert` stop taps and focus on a drawn button? | yes | Live check. A tap lands on the canvas, and `focus()` does nothing. The button can still be drawn. |
| Does `inert` take an element inside a canvas out of the accessibility tree? | no | Read with `Accessibility.getFullAXTree` over CDP. A button with `inert`, set in the markup or later, is still listed as a button with its name and isn't marked ignored. The same in a plain `<canvas>` with no `content` or `layoutsubtree`. Outside a canvas the button is ignored with the reason `inertElement`. A paint, new text and a second CDP session made no difference. |
| Does `aria-hidden` take it out? | yes | Same script. |
| With both, does the tree match the fog? | yes | Compared by name at four points in a game played by emulated touch, with squares clear, remembered and never seen. |
| Is the game winnable? | usually | A simple bot that knows only what it has seen won 83% of 3,000 maps, in 6.4 turns of the 10 on average. |

Script in the paint event: 1.2 to 1.8 ms a frame, most of it the fog, which is worked out in JavaScript at 108 by 126 pixels.

**On an Android phone (Chrome 161, reported by the page on 2026-12-23): 68 paints a second**, 2.2 ms of script a frame, canvas 1248 by 1946.

## Not verified

- What TalkBack or another screen reader says. The tree was read by script.
- A whole game by finger on a phone.

## For the index

- Chromium 159 leaves `inert` elements inside a `<canvas>` in the accessibility tree. Add `aria-hidden="true"`. Six game pages that relied on `inert` alone (`/rpg-menu/`, `/card-table/`, `/boiler-bot/`, `/pause-settings/`, `/line-runner/`, `/form-machine/`) were given both, and none of their inert controls is in the tree now. Other pages on the site that use `inert` inside a canvas have not been checked.
- This is worth a Chromium bug. The reproduction is `<canvas><button inert>x</button></canvas>` and the accessibility tree.
