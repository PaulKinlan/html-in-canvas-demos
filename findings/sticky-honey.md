# position: sticky, in honey (`/sticky-honey/`)

Added 2026-12-25. A drawable scroller with sticky headings. A shader draws the headings as honey, with strings to the rows that come out from under them.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Does `position: sticky` work in a drawable scroller? | Yes, with several sections pushing each other out |
| Can the page tell where the headings are? | Yes, from `offsetTop`, `offsetHeight` and `scrollTop`, within 0.6 px of `getBoundingClientRect()` at nine places |
| Can the rows still be used? | Yes. A checkbox was ticked by a press after scrolling with the wheel |
| How fast is it? | 8 frames a second at scale 3 while scrolling |
| Does the page rest? | Yes, about 2 seconds after the last scroll |

## Facts for the index

- Sticky headings in a drawable scroller stick, and are pushed out by the next section, the same as anywhere else.

## Not verified

- Speed on a phone. The page sends `sticky-honey-perf` after 2.5 seconds.
- How a flick feels, by finger.

## Open ideas

- Honey left behind on the rows that have been under a heading.
