# A page cast in plaster, lit by the time of day (`/raking-light/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Do CSS greys come out of an element's picture unchanged? | yes | Live check: #fff, #404040, #101010 and #ff5a1f gave 255, 64, 16 and 255. |
| Does `output.value` set from script raise `paint`? | yes | Live check. |
| Can shadows be cast from the picture alone? | yes | 44 steps towards the sun for each pixel over the height texture. |

## Not verified

- Speed on the phone with the tree on, which draws every frame: `raking-light-perf` report. With it off nothing is drawn while nothing changes.

## For the index

- A stylesheet can be a height map: greys survive the trip into a texture, so `:active` and `:checked` rules can set depth (Chromium 157).

## On the phone

2026-12-22: no report arrived from the phone, cause not known. Not verified there.
