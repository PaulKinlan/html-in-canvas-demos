# An emoji picker of buttons on a sphere you spin (`/emoji-sphere/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, mouse) on 2026-12-19. Not yet run on the phone.

The idea is Emoji Picker Sphere by Jhey Tompkins (jhey.dev). The search, the roving focus, the flying picture and the code are mine.

| Question | Result | Notes |
|---|---|---|
| Two drawn buttons overlapping | the one drawn last takes the tap, either order | Live check. |
| A button parked with `updateElementGeometry()` at scale 0.001 | takes no tap where it was drawn | Live check. |
| 72 buttons drawn in one paint | each keeps its own hit box | Live check: 72 of 72. |
| Tap a front emoji with the mouse | it's typed into the textarea | Scripted: mind blown. |
| A drag that starts on an emoji | spins the sphere and types nothing | Scripted. |
| Search "heart" | 5 match, the rest fade and park, the first match turns to the front | Scripted. |
| No API | plain buttons, a tap still types |  |

## Things that bit

- A tap in the middle of the sphere often lands between buttons and goes to the canvas. 72 buttons on a 136 px sphere leave gaps of about 15 px. I left it: the gaps are visible.

## Not verified

- Frame rate on the phone. `check:jank` in the test browser (software rendering) logged 5.9 s of long tasks in its run while the sphere turned, far more than any other page in this batch (the next was 0.75 s), so 72 draws a frame may be too many there. Measure on the phone before trusting it.

- The frame rate on the phone with 72 drawElementImage() calls a frame while it spins. The drift stops after 8 seconds untouched.
- Colour emoji on the phone (the test browser has Noto Color Emoji).

## For the index

- A page can draw 72 separate buttons a frame, sorted back to front, and the front one wins each tap (Chromium 157).
