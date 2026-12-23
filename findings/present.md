# A present you wrap and tear open (`/present/`)

Added 2026-12-23. A Christmas card that is a live form is wrapped in paper (four patterns), taped, and tied with a ribbon and a bow. A tag on the bow shows the card's own "To" field. Then it's torn open with a finger.

Measured in the test browser, headless Chromium 159.0.8154.112 with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Does paint drawn over an element in the canvas stop a press reaching it? | No. With a button drawn and red painted over it, `elementFromPoint()` still returns the button (live check) |
| Can a hit region have a shape, with holes in it? | Yes. An empty `drawable` element that is never drawn, placed over the button with `updateElementGeometry()` and cut with `clip-path: path(evenodd, ...)`, was hit on the clipped shape, and the button was hit through the hole (live check). `polygon()` and `inset()` worked too |
| Does the hit box survive a change of `clip-path`? | No. After each change the element took no presses until `updateElementGeometry()` was called again |
| Can a tear uncover the card's controls only where it's torn? | Yes. The page turns the paper that's left on a 6 px grid into a `clip-path` on an undrawn cover. After one touch pull across the message, 902 points were compared with a screenshot: at 874 (97%) the hit test agreed with what was visible, and the rest are along the ragged edge |
| Can a control be made inert without its picture changing? | Yes. Making a button and a field `inert` changed 0 pixels of the next draw. The page uses it for the keyboard only, until a quarter of a control is uncovered |
| Does the tear follow a grain? | In the page's model, yes. A live check runs the page's threshold noise over a straight 200 px tear each way: 454 edge pixels across the page, 591 down it (1.30 times) |
| Can the tag show a live field from inside the wrapping? | Yes. The shader reads the field's rectangle out of the card's texture, so the tag says whatever was typed before wrapping |
| How fast is it on the phone? | Reported by Paul's phone (Android, Chrome 161, 23 Dec): 34 paints a second, 1.6 ms of script each, canvas 1248 by 1920 |
| Does it hold still while it loads and its checks run? | Yes. `check:jank`: cls 0, scroll 0, focus 0, 1 GL context, 14 MB, 1.68 MP. `draw-size` audit at scale 2.625: 0 wrong sizes |

## Corrected on review, 2026-12-23

The first version said there was no way to give a hit region a shape, and asked for one as an API request. That was wrong: `clip-path` had not been tried. It stopped presses in script instead, and had a fault with it: after a touch drag, which ends with no click, the next click on the card was ignored. The cover replaces all of that.

## Things that bit

- A flap's sheet coordinate can be negative. The first version used `x > -0.5` to mean "the flap is here", so the left flap vanished as soon as it folded over. The distance from the fold is used instead.
- The first tear width (10 px) made a strip too thin to free a 40 px field in one pull. It starts at 24 px now and widens as you pull.
- The relief of the card under the paper was too strong at first: the heading could be read through it.

## Not verified

- Touch on a real phone with the cover. In the test browser touch was sent through the DevTools protocol: a pull tore the paper, the page didn't scroll, and the first tap afterwards worked.
- How the sounds come across. Paul said the first version "could be better" (filtered noise only). The second builds the tear from a buffer of short fibre crackles played faster with speed, a band of noise that rises in pitch, and a snap at the start; folds get a crinkle, a swish and a landing tap, tape a zip and the bow a pop. Headless Chromium has no audio output, so only the absence of errors was checked.

## For the index

- Hit testing: paint drawn over an element doesn't block input to it. An undrawn `drawable` element does, once `updateElementGeometry()` has given it a box.
- Hit testing: `clip-path` shapes the hit region, holes included. Call `updateElementGeometry()` again after changing it.
- Accessibility: `inert` leaves a control's picture unchanged.
