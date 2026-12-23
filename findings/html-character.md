# A character who talks in HTML (`/html-character/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL, 412 by 900). Idea 41 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

Moss is a three.js character at a night-market stall. His speech bubble is a drawable element on a plane in the scene, and each reply is written into it with `streamAppendHTML()` a few characters at a time. Things he hands over (`[data-give]`: a shop form, a quest checklist, a map of buttons) are moved out of the bubble with `moveBefore()` into cards of their own, which fly to the front of the counter.

| Question | Result | Detail |
| --- | --- | --- |
| Does `streamAppendHTML()` with the default sanitizer keep form controls? | no (measured) | `<p>Here:</p><form><select>…</select><button>…</button></form>` left only `<p>Here:</p>`. |
| With a `Sanitizer` that allows `form`, `select`, `option`, `button`, `input`, `label`, do the controls stay and the dangerous parts go? | yes (measured) | Controls kept; `onclick`, `onerror` and `<script>` removed; no payload ran when the button was clicked. |
| Does each streamed chunk raise `paint` naming the element? | yes (measured) | 5 of 5 chunks, one frame apart, each raised one `paint` with the element in `changedElements`. |
| Is a control in a half-streamed reply live? | yes (measured) | A `<select>` with 2 of 3 options streamed was hit by `elementFromPoint` where drawn and changed to its second option; after the rest arrived it had 3 options and kept the value. |
| Does `moveBefore()` keep a handed-over control's state? | yes (measured) | A focused `<select>` at index 1 moved into another drawable element kept focus and index. |
| Are the reply buttons and text field in the 3D bubble hit where they are drawn? | yes (measured) | In the hidden copy, with the surfaces' pointer set at each projected centre as a press does: 2 of 2 hit ("What do you sell?" and the text field). With the lamp glow counted as an occluder: 0 of 2. |
| Does the built-in model write usable HTML for the shop, quest and map? | not verified | The test browser reports `LanguageModel.availability()` as `downloadable`. |
| Graphics budget | measured | One WebGL context, 15.5 MB and 0.88 MP of canvas at 412 px and scale 2.625 (`npm run check:jank`). |

## Things that bit

- The glow sprites round the lamps had no `noOcclude`, so `HTMLSurfaces` counted the lamp's glow as covering the bubble and parked its hit box at every press: on a phone no reply button or the text field worked, only the Say button below the glow. The first version of the hit check projected the button but never set the surfaces' pointer, so the occlusion raycast never ran and the check passed. It now presses every control the way a finger does (pointer set, then `elementFromPoint()`), and fails with the glow put back. Found by a review from another thread on 2026-12-23.
- A held card went behind the bubble at phone width. The bubble now steps aside while a card is held.

- `form.elements.item` is the collection's own `item()` method, so a `<select name="item">` can't be read that way. The shop's select is named `goods`.
- A live check clicked a `<button>` inside a fixture `<form>` and submitted it, which navigated the page to `?i=A` and left the checks waiting for a tap. Fixture forms need a `submit` listener that calls `preventDefault()`.
- In Chromium 159 a 2D fixture canvas with only `layoutsubtree` got no `paint` events at all; with `content="drawable"` it got one per change.
- The test stage sits over the bottom 340 px of the window, so a check that hit-tests the visible scene can land on the stage. That check runs in the hidden copy instead (`apart: true`).
- The bubble draws over the stall (`depthTest: false`), so the awning and posts are marked `noOcclude`, or the HTMLSurfaces raycast would park the bubble's hit box behind them.

## Not verified

- The built-in model's replies: on a phone where `LanguageModel` is downloadable, press "Download the built-in model", then type to Moss. The system prompt gives the exact HTML for the shop, quest and map; whether the model copies it is the open question.
- Frame rate on the phone, and how the streamed bubble reads with TalkBack (the reply is `aria-live="polite"`).
- Browser translation of the bubble's text inside the canvas.
- Touch selection of the bubble's text on the phone.

## For the index

- 3D (`/html-character/`): `streamAppendHTML()`'s default sanitizer drops form controls; a custom `Sanitizer` keeps them and still strips handlers and scripts. Each streamed chunk raises `paint` naming the element, and a half-streamed `<select>` is already live (C159).
