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
