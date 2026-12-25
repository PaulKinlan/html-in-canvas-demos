# Gold leaf on a CSS initial-letter (`/gilded-letter/`)

Added 2026-12-25. `initial-letter` sets a letter five lines tall. A shader paints an illuminated panel behind it and lays loose gold leaf over it, which comes off as you rub.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Does `initial-letter` work here? | Yes. With `initial-letter: 4`, four lines started to the right of the letter |
| Can a page find the letter's box? | Yes, from a `Range` round the second letter and the line height. When the text goes underneath, a `Range` round the first letter gives the width |
| Can you rub it without scrolling? | Yes, with simulated touch. An empty box over the letter has `touch-action: none`. The page scrolled 0 px from there and 111 px from the text |
| How fast is it? | 10 frames a second while rubbing |
| Does the page rest? | Yes. 0 frames in 0.8 seconds |

## Facts for the index

- A `Range` round the first character of a paragraph gives the box of its `::first-letter`, with `initial-letter` as well.

## Not verified

- Speed on a phone. The page sends `gilded-letter-perf` after 2.5 seconds.
- Catching the light by tilting a real phone.

## Open ideas

- Gild a word you've selected.
- A brush that lays the leaf on.
