# A river goes round your words (`/old-rivers/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. It drew 56 paints a second on my phone (Chrome 161, Android, 2026-12-23).

| Question | Result | Notes |
|---|---|---|
| Can the words of an editable heading be obstacles without reading pixels back? | yes | A `Range` over each word gives its box in the page. |
| Does the river stay out of the words? | yes | 9,000 steps in Node past six boxes: no point inside a box and none outside the map. It cut off 34 loops. |
| What does a step cost? | 0.12 ms | Node on the test machine, about 200 points. Not measured on a phone. |
| What if there's no way round? | it goes underneath | The route search charges 60 times as much for crossing a word, so it does it only when it must. |
| Does it stop drawing? | yes | A minute after the last input. With reduced motion the map is drawn once. |

The bends follow Howard and Knutson (1984). The weight of the bends upstream has to fade over about 1.25 river widths. At 3.2 widths, bends shorter than about 16 widths died out and the river went straight.

## Found in the review of 2026-12-23

- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- Touch on the phone, beyond opening the page.

## For the index

- `Range` boxes for each word are enough to make text an obstacle, with no readback (Chromium 157).

## Open ideas

- Two rivers that join.
- Real place names, and a river you can follow downstream by scrolling.
