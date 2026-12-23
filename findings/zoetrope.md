# Zoetrope of a form (`/zoetrope/`)

Idea 6 of the "Paper, dioramas and pop-up books" group. A 2D drawable canvas with a ticket form in it and a drum drawn round it. The strip inside the drum is 12 `captureElementImage()` pictures of an inert copy of the form at 12 states built from what's in the real form (blank, the name a quarter at a time, tickets, day, skates, Send pressed, the SENT stamp coming down). The viewer under the drum shows the picture opposite the slit passing the middle; when the drum stops on a slit the viewer draws the live form.

Question: can `captureElementImage()` snapshots be held as an animation strip, closed correctly, and swapped for the live element at one position?

## Results

Measured in headless Chromium 159.0.8154.112, 2026-12-23, at 412 px wide and device scale 2.625. Snapshot counts are from `window.__gfx.snapshots` (the graphics guard).

| What | Result |
|---|---|
| 12 snapshots of an input, each drawn, copied into a plain canvas and closed, one per paint (live check) | Open before 0, after 0; 12 of 12 copies different |
| Snapshot of an unticked checkbox, then tick it and draw both (live check) | Different (red channel totals 214306 and 34095) |
| Draw a snapshot after `close()` (live check) | `InvalidStateError: ... The ElementImage has been closed.` |
| Page load, strip made, then the live checks | 26 made, 0 open, peak 1 |
| CDP touch on the name box at rest, type " II" | Focus on `#who`, value "Ada Lovelace II" |
| Touch flick on the drum | 902 degrees a second after 0.5 s; strip made again (38 made, 0 open, peak 1); settled on a slit about 8 s later |
| Touch on the name box after it settled, type "!" | "Ada Lovelace II!" |
| `npm run check:jank -- /zoetrope/` | ok: no shift, scroll or focus moves, 0 snapshots open at the end, 10.5 MB in canvases |

## How it's built

- One state per paint event: the copy is changed in one, the picture is taken in the next, because a snapshot is of the last painted state. The picture is drawn into the drawable canvas at the top left, copied out with `drawImage()` into a plain 2D canvas (4 by 3 pictures at 1.5 pixels per CSS pixel, 1.46 megapixels), and closed. The scene is then drawn over it in the same paint, so the visible canvas never shows it.
- The strip is made when the drum first comes into view, and again when the drum is spun after the form changed.
- The viewer shows the last picture a slit uncovered since the previous frame, so the animation runs at slits per second (about 30 at a hard flick), not at the screen's frame rate. Slow, it's a window the width of the slit sliding over the picture.
- The live form is drawn only when the drum is still and on a slit; otherwise its hit box is parked at a point with `updateElementGeometry()`.
- The drum is drawn in 2D as a cylinder: the far half of the wall, seen from inside, in slices 1.2 degrees wide, each one the matching column of a picture from the strip, so the pictures curve round the inside of the wall. The near half, seen from outside, is one path (the band under the slits and the pieces between them), filled with one gradient so there are no seams between pieces. The first version drew flat pieces in separate fills and showed a line at every join (Paul, 23 Dec 2026: "low quality").
- Slices drawn side by side with a fill behind them showed a hairline of the fill between every slice. Each picture slice is drawn half a pixel wider on both sides, and the darkening towards the sides is one gradient over the whole wall, not one per slice.

## For the index

- `captureElementImage()` pictures can be kept as an animation by copying each into a plain 2D canvas with `drawImage()` and closing it in the same paint. Peak open: 1.
- Twelve states need twelve paint events: a snapshot is of the element as last painted.
- `drawElementImage()` of a closed `ElementImage` throws `InvalidStateError` (Chromium 159).

## Not verified

- Frame rate and the look of the strobe on my phone.
- Whether the plain strip canvas (about 6 MB) matters on the phone.

## Open ideas

- A praxinoscope: mirrors in the middle in place of slits, so the picture is steady and bright.
- Let the strip be any 12 moments the user picks (a scrubber that takes a picture on each tap).
