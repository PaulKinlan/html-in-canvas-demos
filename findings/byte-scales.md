# Brass scales that weigh what you drop on them (`/byte-scales/`)

Added 2026-12-25. Cards, files, links and text are dropped on the pans of a balance, which leans by their size in bytes.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Does drag and drop work inside a drawable canvas? | Yes. A real mouse drag moved cards from the shelf to either pan |
| Does it take things from outside? | A made-up `DragEvent` with a 3.4 MB file in it added a card with the right size. A real drag from another program hasn't been tried |
| Do the six cards balance? | Yes. The family (25) and the character (3) level with the flag of Scotland (28) |
| Is a card where you see it while it swings? | The pans are moved with a CSS transform that matches the drawing, and a card in a tilted pan is drawn from the page |
| How fast is it? | About 9 frames a second at scale 3 while swinging |
| Does the page rest? | Yes. 0 frames drawn once the beam's still |
| With reduced motion? | The beam goes straight to its place and cards don't fly |

## Facts for the index

- `dragstart`, `dragover` and `drop` reach a button inside a drawable canvas with no extra work.
- A `File` in a `DataTransfer` gives its size without being read.

## Not verified

- Speed on a phone. The page sends `byte-scales-perf` after 2.5 seconds.
- Holding a card down to drag it on Android.
- Dropping a real file, link or piece of text from another window.
- The sounds and the vibration.

## Open ideas

- Weigh whole pages, by dropping a link and adding up what it loads.
