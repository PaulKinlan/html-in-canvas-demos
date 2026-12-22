# Draw a circle on a page to open a portal to another one (`/circle-portal/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Sling Ring by Jhey Tompkins (jhey.dev). The two pages, the circle test and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A square button drawn clipped to a circle by the canvas | still takes a tap in its corner outside the circle | Live check. |
| The same with `clip-path: circle(50%)` on the button | corner goes to the element drawn under it, middle to the button | Live check. |
| A traced circle by mouse | opens the portal; Alert me pressed through it; a click in the square's corner reaches the article | Scripted run. |
| No API | both pages as plain HTML |  |

## Things that bit

- Nothing needed a second try.

## Not verified

- Tracing a circle with a finger on the phone, with `touch-action: none` on the drawn article while drawing is on.
- The other page's select opening its native picker from inside the circle.

## For the index

- `clip-path` on a drawn element shapes its hit area, wherever the canvas draws it. A canvas clip doesn't. So to make a drawn element take taps only inside a shape, give the element the same shape in CSS.
