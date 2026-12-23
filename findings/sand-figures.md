# Sand that finds the words (`/sand-figures/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a form's picture be the clamps of a vibrating sheet? | yes | One cell for every 2 CSS pixels, 900 steps a second. Ink holds the height at zero. |
| Does the sand spell the words with nothing else added? | no | Gaps narrower than about a quarter of a wave hardly move, so they fill in and a word is one block. |
| What fixes it? | extra shaking near the ink | A blurred copy of the ink sets a least amount of shaking for the free parts next to it. |
| Are the still lines in the right places? | yes, in one dimension | The live check runs the same rule on a string and compares it with the exact answer. |
| Does an edit move the sand? | yes | The clamps are read again after a `paint` event that names the form. |

## Things that bit

- Pushing grains away from a high heap by its slope made stripes, because the push overshot. A random step for grains in a high heap spreads them with no pattern.

## Not verified

- Speed on the phone: `sand-figures-perf` report after 2.5 seconds of shaking.
- What the note sounds like.

## For the index

- An element's picture can be the boundary of a standing wave, and particles that only avoid movement will draw the element (Chromium 157).

## Open ideas

- Drive the sheet with the microphone, so you can sing at a form.
