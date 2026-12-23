# Skaters carve the words on an ice rink (`/ice-rink/`)

Added 2026-12-23. The words of an editable element are drawn faintly under the ice. Skaters steer by its ink and scratch the letters. After an edit a resurfacing machine clears the ice and they carve the new words.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Can the ink steer the skaters so the scratches spell the words? | Yes. Six skaters carved 97% of the squares of "Let's skate" in 26 s of page time and "Ho ho ho" in 21 s. In the live check four skaters carved 97% of "HO" (419 squares of 3 px) in 15.3 simulated seconds |
| Do the deep cuts stay inside the letters? | Yes, 0 of 5,413 outside in the live check. Each piece of a cut is up to 1.5 px long and its end is looked up in the ink. Outside the letters the blades leave a faint trace |
| Does an element drawn at 0.2 `globalAlpha` still take a tap? | Yes. `elementFromPoint()` gave the element, and a click on the drawn words focused it |
| Can the words be changed while it runs? | Yes. Typing sends the skaters off, the machine clears the ice about a second after the last key, and they carve the new words |

## Facts for the index

- A focused element's caret is in its picture. The skaters carved it until the ink map left out its colour (also on `/fairy-lights/`).

## On a phone

- `ice-rink-perf` from Android Chrome 161, 2026-12-23, on the preview of PR 198: 59.8 paints a second with 6 skaters, canvas 416 by 490 CSS px.

## Second check, 2026-12-23

By simulated touch at 412 px in headless Chromium 159: a sentence of 57 words, a 34-letter word, two lines, an empty rink, more skaters while they rest, "Clear the ice" pressed twice, and an edit while the machine was running. No faults found.

## Not verified

- The words typed with a phone's own keyboard.

## Open ideas

- Skate it yourself: a finger leads one skater.
