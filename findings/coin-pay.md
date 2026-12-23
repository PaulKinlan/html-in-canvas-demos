# A coin that takes payment (`/coin-pay/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone. After Ragged Edge's Wise icon transitions (`docs/ui-watch/2026-12-21.md`).

| Question | Result | Notes |
|---|---|---|
| Can a form's picture be the relief of a metal face? | yes | White is raised. A small blur gives the letters sloping sides. |
| Can one element be both faces? | yes | The shader keeps the last struck face and strikes the changed form into the other one while it faces away. |
| Do an input and a button work on a leaning disc under a camera? | yes | `updateElementGeometry()` takes the camera as a perspective matrix. The live check compares it with the shader's rays. |
| Does the keyboard focus survive the flip? | yes | Pay and Again are the same `<button>` with new text. |
| Does it stop drawing? | yes | No frames once the coin and the lamp are still. |

## Found in the review of 2026-12-23

- The table's marble and the grain of the metal used the old `fract(p * vec2(123.34, 456.21))` hash, missed by the fix that went round the other pages. Neighbouring cells can round it differently on a phone GPU, which showed as a line down the page on /aurora-type/. It uses the whole-number hash now. Not yet looked at on the phone.

## Not verified

- Speed on the phone: `coin-pay-perf` report after 2.5 seconds of movement.
- Typing on the coin with a phone's keyboard.

## For the index

- One drawable element can be both sides of a turning object: keep a copy of its last picture and change the element while that side is hidden (Chromium 157).

## Open ideas

- The sound of a coin settling.
- A stack of coins, one for each line in a basket.
