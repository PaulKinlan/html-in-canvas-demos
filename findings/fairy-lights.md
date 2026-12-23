# A heading in fairy lights (`/fairy-lights/`)

Added 2026-12-23. An editable heading is spelled in fairy lights on one drooping wire. The bulbs are placed from the heading's picture, their light is multiplied over the room and the card below, and pulling one bulb loose puts the whole string out until it's found.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Can bulbs be placed from the heading's picture? | Yes. The heading is drawn on a clear canvas, copied into a plain `willReadFrequently` canvas with `drawImage()` and read once. A distance transform on a 2 px grid finds the middle of each stroke. "Noel" at 132 px got 41 bulbs. The live check puts all 9 bulbs of "HI" on ink |
| Do they move when the heading is edited? | Yes, on each `input` event. "Ho ho ho" got 42 bulbs. The live check gets 3 bulbs for "I" and 15 for "HIH" |
| Is the heading legible as bulbs? | At 132 px, yes. Below about 60 px, with bulbs 9 px apart, the letters are hard to read. The heading's type shrinks to fit two lines, so long text ends up small |
| Does the light fall on the text below? | Yes. The live check measures the cream card under a red bulb against the same card away from it |
| Can a bulb be pulled loose and found? | Yes. A drag of more than 8 px on a bulb takes it out and the string goes dark. The heading is `inert` while it's dark, and pressing the loose bulb brings the string back |
| Speed on a phone | 60 paints a second with 94 bulbs on Paul's phone (`fairy-lights-perf`, Chrome 161, Android, 2026-12-23) |
| Can a bulb be pulled straight down without scrolling the page? | Only with a non-passive `touchstart` listener that cancels a touch on a bulb. With `touch-action: pan-y` alone the page scrolled 75 px |

## Facts for the index

- Place things from an element's picture on `input`, not on `paint`: a blinking caret raises a paint event naming the element twice a second (also found on the showcase pages).

- A focused element's caret is in its picture. A page that reads the picture as ink has to leave the caret out, here by its colour. `/ice-rink/` carved it before that was fixed.

## Not verified

- Whether pressing a bulb by touch ever puts the caret in the heading on a phone. The page calls `preventDefault()` on `pointerdown` over a bulb and focuses the heading itself on a tap.
- The clicks (Web Audio, no sound in headless).

## Open ideas

- Bulbs along the outline of the letters instead of their middle.
- Light every heading on the page from one string.
