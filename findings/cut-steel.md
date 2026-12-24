# Words cut out of steel (`/cut-steel/`)

Added 2026-12-23. A torch follows the outline of live text on a steel plate, and each letter drops out when its outline is finished.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can the outline of live text be a path? | Yes. One readback for each edit gives a grid of ink at 1 cell per CSS pixel. Plain script finds the separate shapes and walks round their edges. An "O" gives one shape with two closed lines (live check) |
| Can an edit cut only what is new? | Yes. A shape that's at least 98.5% inside a hole that's already there stays cut. After adding an "s" to "metal", only the "s" was cut. If the type has to shrink to fit, every letter has moved, so it all gets cut again |
| Do the old holes close? | Yes. They fill with hot steel that cools down |
| Does the caret get cut out? | It would've, because it's ink in the picture. So `caret-color` is `transparent` and the shader draws one from the selection's rectangle |
| What if the words are too long? | The type gets smaller, down to 50 px, and past that the page says that the end is hidden. The torch goes faster for a lot of words, so that it takes about 25 seconds at most. The most shapes it cuts is 39 |
| How fast is it? | 11 frames a second in the test browser at scale 3 |
| Does it stop? | Yes, 14 s after the last cut. 0 frames drawn at rest |

## Facts for the index

- Text that's aligned to the start doesn't move the letters before an edit, so work that's already been done on them can be kept.

## Not verified

- Speed on a phone. On a device with Chrome 159 it drew 60 paints a second at 960 px wide, 2026-12-23. The page sends `cut-steel-perf` after 2.5 seconds.

## Open ideas

- Bridges in the letters, like a real stencil.
- Send the outlines to a real cutter as an SVG path.
