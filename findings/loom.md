# A page knitted from one length of yarn (`/loom/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can part of an element stop taking presses while the rest works? | yes | An empty drawable element is stretched over the missing part and placed last. |
| Does moving that empty element repaint the page? | no | No paint event named the page. |
| Can the page be read once it's knitted? | yes, 27 px and up at 7 px stitches | The colour is taken mostly from the exact point on the yarn. One colour for each stitch would be too coarse for small text. |
| Does a control below the hole still work? | yes | Real touch: with a third of the page undone, a tap in the hole did nothing and a tap on the slider moved it. |
| Is `::first-line` in the picture? | yes | Red pixels in the first line only. |

## Things that bit

- The edit effect restarted on every change, so a slider that was still moving never showed its new place. Each frame now changes a random share of the stitches.
- A page that fits its content only just will overflow with a different font. The heading wrapped at 112 px and pushed the checkbox off the bottom.

## Not verified

- Speed on the phone: `loom-perf` report after 2.5 seconds of movement.

## For the index

- An empty drawable element, placed last, blocks presses on a chosen part of another element with no repaint and no `clip-path` (Chromium 157).

## Open ideas

- Export the page as a knitting pattern: the stitch grid and its colours are already there.
