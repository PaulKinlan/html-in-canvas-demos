# An invite button that opens into a form through a pixel mask (`/invite-mask/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Generative Sprite Masks by Jhey Tompkins (jhey.dev). The form, the noise, the row-run clips and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A clip of 121 cell rectangles in a checkerboard | draws the element only in its cells | Live check: alpha 255 in an open cell, 0 in a closed one. |
| A draw clipped to the left 10 px of a 220 px button | still gives the whole button its hit box | Live check: a tap 190 px outside the clip hits it. |
| Opening, at 450 ms of 900 | button, bands and form in their cells | Screenshot. |
| No API | plain button and form |  |

## Things that bit

- Nothing in this page needed a second try. The form is `inert` until the mask finishes, so Tab can't reach controls you can't see.

## Not verified

- Frame rate on the phone with three clip paths of up to a few hundred rectangles each frame.
- Focus moving into the form on the phone, and the keyboard opening.

## For the index

- A clip doesn't shrink a hit box, whatever its shape (Chromium 157): a page that reveals a control through a mask has to park it until it's whole.
