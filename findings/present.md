# A present you wrap and tear open (`/present/`)

Added 2026-12-23. A Christmas card that is a live form is wrapped in paper (four patterns), taped, and tied with a ribbon and a bow. A tag on the bow shows the card's own "To" field. Then it's torn open with a finger.

Measured in the test browser, headless Chromium 159.0.8154.112 with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Does paint drawn over an element in the canvas stop a press reaching it? | No. A live check paints a red sheet over a drawn button, and `elementFromPoint()` at the middle of it still returns the button. There is no way to give an element's hit region a shape |
| Can a control be covered without its picture changing? | Yes. Making a button and a field `inert` changed 0 pixels of the next draw, and took the button out of `elementFromPoint()` (it returned the parent div) |
| Can a tear uncover a control only where it's torn? | Partly, by the page's own bookkeeping. A 6 px grid on the CPU repeats the tear. A press on paper is stopped in the capture phase and starts a tear. A control stays `inert` until 60% of it is uncovered. With 70% of the "To" field torn free, a click on its covered part left focus on the body, a click on the torn part focused it, and typing changed its value from "Gran" to "Grandad" |
| Does the tear follow a grain? | In the page's model, yes. A live check runs the page's threshold noise over a straight 200 px tear each way: 454 edge pixels across the page, 591 down it (1.30 times) |
| Can the tag show a live field from inside the wrapping? | Yes. The shader reads the field's rectangle out of the card's texture, so the tag says whatever was typed before wrapping |
| How fast is it on the phone? | Reported by Paul's phone (Android, Chrome 161, 23 Dec): 34 paints a second, 1.6 ms of script each, canvas 1248 by 1920 |
| Does it hold still while it loads and its checks run? | Yes. `check:jank`: cls 0, scroll 0, focus 0, 1 GL context, 14 MB, 1.68 MP. `draw-size` audit at scale 2.625: 0 wrong sizes |

## Things that bit

- A flap's sheet coordinate can be negative. The first version used `x > -0.5` to mean "the flap is here", so the left flap vanished as soon as it folded over. The distance from the fold is used instead.
- The first tear width (10 px) made a strip too thin to free a 40 px field in one pull. It starts at 24 px now and widens as you pull.
- The relief of the card under the paper was too strong at first: the heading could be read through it.

## Not verified

- Touch: one finger tearing on the card while the table margin above and below still scrolls the page. The card gets `touch-action: none` only while it's wrapped. The test browser was driven with a mouse.
- How the sounds come across. Paul said the first version "could be better" (filtered noise only). The second builds the tear from a buffer of short fibre crackles played faster with speed, a band of noise that rises in pitch, and a snap at the start; folds get a crinkle, a swish and a landing tap, tape a zip and the bow a pop. Headless Chromium has no audio output, so only the absence of errors was checked.
- Whether a tap on paper moves focus on Android. On desktop the capture-phase `preventDefault()` plus `inert` kept focus on the body.

## For the index

- Hit testing: paint drawn over an element doesn't block input to it; there is no shaped hit region. Cover a control with `inert` (no change to its picture) and stop presses in the capture phase.
- Accessibility: `inert` on a covered control in a drawable canvas keeps it out of the tab order and leaves its picture unchanged.

## API requests

- A way to give an element's hit region a shape or a mask (for example from an alpha texture), so a canvas that draws over part of an element can say which part still takes input.
