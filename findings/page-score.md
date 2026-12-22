# A page played as music (`/page-score/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone. The test browser has no sound.

| Question | Result | Notes |
|---|---|---|
| Do different words give different notes? | yes | Live check: two lines with 14 notes each, and the tunes differ. |
| Does a lower line give lower notes? | yes | Live check: average string 3.8 on the first line and 18.8 on the third. |
| How much is read back? | 48 by 30 pixels for each edit | Averaged on the GPU first. Nothing while it plays. |

## Not verified

- What it sounds like, and whether the sound and the playhead stay together on the phone. Notes are started from the paint handler, so a slow frame makes a late note.

## For the index

- Average an element's picture down on the GPU before reading it. A layout can be summarised in about 1,400 pixels.

## On the phone

2026-12-22, Android Chrome 161, 1248x1920 canvas: 25 paints a second, 0.8 ms of script each. That figure counted the time before Play was pressed, so it is not the drawing rate. The page now measures only frames that follow each other.

After that visit the strings moved to a half-size target and their light to a smaller one, because they're soft. Only the words are drawn at every pixel. In the test browser at 3x (software rendering) it went from 6.5 to 9.3 paints a second. Not yet run on the phone.
