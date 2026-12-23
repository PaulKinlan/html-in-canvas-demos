# A contraption that fills in the form (`/form-machine/`)

Measured in headless Chromium 159.0.8154.112 (412 px wide) on 2026-12-23. Not run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a physics chain work a real form from start to finish? | yes | `machine.js` run alone in Node: 200 of 200 runs reached the button with every part worked, 13.6 s on average and 15.8 s at most. In the page, 10 of 10 fast runs sent complete FormData. |
| Which events does `click()` on a drawn radio button fire? | click (not trusted), input (trusted), change (trusted) | Live check. A listener that looks only at `change` can't tell a script from a person. |
| Does setting `value` from script fire anything? | no | The machine sends its own `input` events for typing and for the slider, and those aren't trusted. |
| Does `:user-invalid` match after a script empties a required field and sends the events? | no | `:invalid` does. |
| Can the machine send a form with a gap in it? | no | Live check: the ball presses the button through `click()`, the browser fires `invalid` and there's no `submit`. |
| Can a person join in? | yes, by emulated touch | Tapped a tilted text box and typed, tapped a domino's radio button, picked up a ball, and dragged the slider. The page didn't scroll. |

Script in the paint event: 0.6 to 0.7 ms a frame, with the physics at ten steps a frame. That leaves out rasterising.

## Not verified

- Frame rate on the phone (`form-machine-perf` report after 8 s), picking up a ball with a real finger, and the on-screen keyboard over a tilted text box.
- A screen reader. The status line is a live region and may be too talkative.

## For the index

- `click()` on a radio button or checkbox fires a trusted `change` in Chromium 159, though the click isn't trusted.
- `:user-invalid` doesn't match after changes made by script.
