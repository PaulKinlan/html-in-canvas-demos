# A garden grown by CSS random() (`/random-garden/`)

Added 2026-12-25. CSS `random()` rolls the colour, pattern and size of nine butterflies and the shape and place of nine flowers. A shader reads the numbers and draws them.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Does each element get its own number from one rule? | Yes. Twenty boxes got more than 15 different widths |
| Does a number stay put? | Yes, across a second read and a style change |
| Does a new element get a new one? | Yes, a clone does too |
| Does it work in an unregistered custom property? | It stays as the text `random(…)` |
| How fast is it? | About 11 frames a second, and 16 at 320 px wide |

## Facts for the index

- `random()` in a registered `<number>` property computes to a number that `getComputedStyle()` gives back, so a stylesheet can roll the inputs of a shader.
- Steps are a third argument: `random(0, 100, 10)`. The `by` keyword is invalid in Chrome 159.

## Not verified

- Speed on a phone. The page sends `random-garden-perf`.
- A browser without `random()`. The page says so, but I had none to try that also draws HTML in a canvas.

## Open ideas

- Two butterflies that breed, with a child that takes one number from each.
- Sharing one roll between elements.
