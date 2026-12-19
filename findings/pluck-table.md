# A table whose grid lines are strings you can pluck (`/pluck-table/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Pluckable Grid by Jhey Tompkins (jhey.dev). The table, the strings, the content wobble and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A column edge from a cell's `offsetLeft + offsetWidth` | lands on the drawn table's own border | Live check: the pixel at the computed edge is the red border. |
| A checkbox in a drawn table cell | takes the tap at its drawn place | Live check. |
| A mouse moved across a column line | bends it, releases it, rings, 330 Hz note | Scripted run. |
| Copy of the drawn table taken with `drawImage()` inside the same paint | holds the table as drawn in that paint | Dumped the copy to PNG during a pluck. |
| No API | plain table, no strings |  |

## Things that bit

- My first band fill had a wrong width that went negative, which erased the column to the left of the string. I took the copy canvas out as a PNG to rule out a stale copy before finding it.
- Strips shifted by the same amount across the whole band tore the checkboxes in half at the band's edge. Slices across the band with a shift that fades to 0 at the edge fixed it.

## Not verified

- A sideways drag plucking column lines on the phone while a vertical drag still scrolls (`touch-action: pan-y`).
- Up to about 220 `drawImage()` calls per moving string per frame, on the phone.
- The sound on the phone (Karplus-Strong buffers made on each pluck).

## For the index

- Content near a moving canvas drawing can be bent with it by drawing slices of a `drawImage()` copy of the canvas. The copies have no hit boxes, so controls under the bend stay usable at their real place.
