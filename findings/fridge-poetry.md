# Fridge magnet poetry (`/fridge-poetry/`)

Added 2026-12-23. One `<p drawable>` holds every word on a fridge. Each word is drawn as a magnet from its own rectangle of the paragraph's picture. The order of the magnets on the top door is the text of a `<textarea>`, in both directions.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at scale 1 and 2.

| Question | Result |
|---|---|
| Can one word be cut out of a paragraph's picture? | Yes. `Range.getBoundingClientRect()` minus the paragraph's own rectangle gives the source rectangle. "by" had 138 pixels of ink in the paragraph and 138 drawn alone |
| Do the ranges and the picture agree after the text is rewritten? | Yes, in the paint event that names the paragraph. "by" moved from 91 to 205 px and had 136 pixels of ink, against 138 before |
| Does a magnet map back to the text? | Yes. Each keeps its start offset. Tapping the ninth word selected exactly that word in the textarea |
| Does dragging edit the text? | Yes, by touch. The last word moved to the front, and a spare word from the bottom door was added at the end of the line |
| Does typing move the magnets? | Yes. Words that match at both ends keep their magnets. A word that is being typed relabels its magnet |
| Can the paragraph take the presses? | No. It has one hit box. It has `pointer-events: none`, so the canvas gets the press and finds the magnet |
| Does a touch drag scroll the page? | No. A non-passive `touchstart` listener cancels the touch only when it lands on a magnet |

## Things that bit

- A draw with a source rectangle changes what `getBoundingClientRect()` says about the paragraph. A whole draw inside an empty clip at the end of each frame puts it back.
- Words need wide gaps in the paragraph (`word-spacing: 22px`), so that a piece doesn't catch its neighbour.

## How much fits

- The top door holds what can be laid out in it with the lines pushed together. At 412 px that was four lines of seven short words. Typing or pasting more is stopped in `beforeinput`; a word composed by a phone's keyboard is taken off again in `input`.
- A line that's broken because the door is narrow is still one line in the text, until one of its magnets is moved away.

## Not verified

- A phone: dragging, scrolling from the bare door, and speed.
- The click sound. The container has no audio.

## For the index

- Drawing elements: words of one paragraph can be drawn apart from range rectangles, and stay in step when the text is rewritten (measured, C157, `/fridge-poetry/`).
- Accessibility: pieces of one element can't be focused one at a time (as built).

## Open ideas

- Each magnet as its own `<button>`, so that the keyboard can move them.
- Two people on one fridge, over the transports from `/cross-tab/`.
