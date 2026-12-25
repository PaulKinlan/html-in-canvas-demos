# A calendar table that's a house (`/calendar-house/`)

Added 2026-12-25. December 2026 as a `<table>`, with each cell drawn as a window with two shutters.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Is the table still a table? | Yes. Column headings are `<th scope="col">`, days are buttons with `aria-expanded`, and the browser does the layout |
| What does the shader need? | Where the grid starts, the size of a cell, and 35 numbers |
| Does a heading work on its column? | Yes. A tap on Friday opened all four Fridays, one after another |
| How fast is it on a phone? | 57 paints a second in Chrome 161 on Android, 1,248 px wide, reported by the page on 2026-12-25 |
| How fast is it? | About 8 frames a second at scale 3 while a shutter swings |
| Does the page rest? | Yes, 16 seconds after the last touch. 0 frames drawn at rest |
| With reduced motion? | Shutters jump to open or shut, and the snow doesn't move |

## Facts for the index

- One cell can hold both the outside and the inside of a thing, and the shader picks from the one picture.
- This differs from `/advent/`, where each door is its own element with a hit box that swings.

## Not verified

- How the emoji look in Android's font.

## Open ideas

- Any month, from a date input.
- Rowspan and colspan as bigger rooms.
