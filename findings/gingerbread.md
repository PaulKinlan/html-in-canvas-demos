# A gingerbread house with piped words (`/gingerbread/`)

Added 2026-12-23. A form with no backgrounds is drawn as a gingerbread house, its words piped in icing and its buttons drawn as sweets.

Measured in the test browser, headless Chromium 159.0.8154.112 with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Does the distance to the ink give a shape for icing? | Yes. `lib/ink-distance.js` gives a depth into each stroke, which becomes a tube with a radius of 3.4 px |
| Does it give an order to pipe in? | No. It says how far the edge is, not which way a stroke runs. The page puts a Range round each letter (11 of 11 letters of "Paul's House" have a box, live check) and goes round each box clockwise. That is not the order a hand would write in. Tracing the middle of each stroke was not tried |
| Is a placeholder in an input's picture? | Yes, 774 pixels of ink for "Who's in?" (live check) |

## Things that bit

- A Range can't reach the text inside an input, so that is piped left to right as one piece.
- A focus outline is ink too, so it comes out in icing.
- The first version piped four letters at once with one bag. It does one at a time now.

## Not verified

- Speed on a phone. The page sends `gingerbread-perf` after 2.5 seconds of piping.
- The knock and the bell.

## For the index

- A form with no backgrounds or borders has a picture that is only its ink, focus outlines and placeholders included.
