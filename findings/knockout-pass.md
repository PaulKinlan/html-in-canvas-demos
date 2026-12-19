# A conference pass whose word you type shows video through its letters (`/knockout-pass/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Knockout Video Card by Jhey Tompkins (jhey.dev). The pass, the editable word and the code are mine. The video is the site's own test clip, `/media/clip.webm`.

| Question | Result | Notes |
|---|---|---|
| An input reading "II" drawn with `destination-in` over a green box | green stays in the letters, cleared between them | Live check: rgba(0, 192, 0, 255) in a stem, alpha 0 between. |
| The same draw | leaves the input's hit box in place | Live check. |
| Tap the word, delete it, type MAKE | caret in the input, the video follows the new letters | Scripted run with mouse and keyboard. |
| Focus outline and caret | are cut out of the video like letters | Screenshot: the dashed `:focus-visible` outline shows video. |
| No API | plain pass with a text field |  |

## Things that bit

- Nothing needed a second try.

## Not verified

- Cost on the phone. In the test browser `check:jank` logged about 6.3 s of long tasks over its run with the video playing, before and after I moved the repaint to `requestVideoFrameCallback()`, so the cost seems to be the software video decode and draw there, not the paint rate. Measure on the phone.

- Video decode and the knockout together on the phone, and whether the video starts muted without a tap there.
- The on-screen keyboard over the pass, and whether the canvas scrolls the word into view when it opens.

## For the index

- An element with a transparent background works as a live alpha mask: draw anything, then draw the element with `destination-in`. Typing into an input changes the mask with no extra code, and the hit box doesn't change.
