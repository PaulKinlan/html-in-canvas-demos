# A Christmas jumper knitted from a form (`/jumper/`)

Added 2026-12-23. A live form knitted into a jumper between Fair Isle bands of reindeer and snowflakes, with ribbing at the hem. Every stitch takes its colour from the form's picture. Pull the wool and it stretches and springs back.

Measured in the test browser, Chromium 157 headless with software rendering (SwiftShader), 2026-12-23, 412 px wide (C157). Nothing here has been run on a phone yet.

| Question | Result |
|---|---|
| Can a stitch take its colour from one read of the picture? | Yes. Each stitch reads the picture at its middle and picks the jumper's colour where alpha is under 0.45, or the nearest of cream, green and gold. In the live check, 90 of 600 stitches over 56 px cream text came out cream |
| How small can knitted text be? | About 6 stitches tall to read. At the default 5 by 4.5 px stitch the 66 px heading and the 42 px name read clearly, and the 30 px words on the colour buttons only just |
| Do the inputs under the stitches still work? | Yes. A click at the end of the field and typing made "PAULINE", knitted in as it was typed, and a click on the third colour button turned the jumper navy |
| Does the knitting follow a pull? | Yes. The stitches near the grab move with the pointer, up to 60 px, and spring back with a wobble when it's let go. The form doesn't move |
| Does it stop? | Yes. 0 frames in 3 s with nothing changing |

## Things that bit

- A knit stitch hangs over the row below, so each pixel draws the legs of its own stitch and of the stitch above, in that stitch's colour. With only its own legs the rows looked like separate strips.
- My first controls had 24 px labels, which came out as unreadable blobs at a 6 px stitch. The controls now have big type, the stitch starts at 5 px and the slider has no label in the picture (it has an `aria-label`).

## Not verified

- Speed on a phone. One full-screen pass, with two texture reads a pixel. The page sends `jumper-perf`.

## For the index

- Textures: a stitch, tile or cell can take its colour from one read of the element's picture at its middle, and the controls under it stay usable (C157).
