# A game menu stack made of HTML (`/rpg-menu/`)

Measured in headless Chromium 159.0.8154.112 (software rendering, 412 px wide) on 2026-12-23. Not run on the phone, and no real gamepad was used.

| Question | Result | Notes |
|---|---|---|
| Can the Gamepad API drive native focus through drawn HTML? | yes, with a simulated gamepad | A script replaced `navigator.getGamepads()` with a standard-mapping pad and pressed its buttons: d-pad through the root menu, party, equipment radios, item grid and dialogue, A to choose, B back, RB to switch panels, Start to close and open. Every press moved `document.activeElement` to the expected control and the page didn't scroll. |
| Does focus moved by script for a gamepad show the ring? | yes | Live check: `:focus-visible` matches after `focus({ preventScroll: true })` with no key press before it. After a tap, plain `focus()` does not match, and `focus({ focusVisible: true })` does (script with an emulated tap). The menu passes it on every d-pad and arrow move. |
| Is a focus ring in the picture? | only inside the drawn element's border box | Live check: a 4 px outline 4 px outside a button that fills the drawn element is missing, 4 px inside is there. |
| Does a control's client rect follow the panel as it slides? | yes | Live check: panel drawn 60 px across, the button's rect starts at 70 and its layout offset is 10. The pointing hand uses it. |
| Does an image loading in a drawn slot raise a paint event? | yes | Live check: the event names the panel. It's how the save picture appears. |
| Can focus reach a panel underneath? | no | Live check: the lower panels are `inert` and `focus()` on a button there does nothing. A tap on one has the canvas as its target. |

## Things that bit

- Focusing a control before taking `inert` off its panel does nothing and gives no error. Focus was left on the body each time the menu opened or closed.
- `all: unset` on a button inside a drawn element also resets the inherited colour rules set on it by a weaker selector, and it beats `display: grid` on a weaker class. The first run had black text on the Menu button and stacked layouts.

## Not verified

- A real gamepad, on a desktop or paired with the phone.
- Touch on the phone, and how the panels read at that size.
- A screen reader moving through the stack.

## For the index

- Script `focus()` with no key press before it matches `:focus-visible` in a drawn element, but not after a tap; `focusVisible: true` makes it match in both cases (Chromium 159).
- A tap on an `inert` drawable child has the canvas as its target (Chromium 159).
