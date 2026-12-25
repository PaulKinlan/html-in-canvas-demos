# CompressionStream as a hydraulic press (`/gzip-press/`)

Added 2026-12-25. A sheet of text is folded down to the size its bytes compress to, by a press drawn by a shader. Letting go decompresses them and checks every byte.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| How small does each sheet go? | With `deflate-raw`: poem 386 to 225 bytes, JSON 384 to 122, "ha" 120 times 359 to 9, 168 random bytes to 173 |
| Does it all come back? | Yes. The poem came back the same, byte for byte |
| Do the pleats fit the space? | Yes. Their heights added up to the height of the sheet within 0.1% at six heights |
| Does the page rest? | Yes. 0 frames in 0.8 seconds after the press stopped |

## Facts for the index

- `CompressionStream('deflate-raw')` leaves out the gzip header and checksum, which matters for inputs of a few hundred bytes.

## Not verified

- Speed on a phone. The page sends `gzip-press-perf` after 2.5 seconds.
- That Android has a font with all 256 braille patterns.

## Open ideas

- Drop a file of your own on the press.
- Put the three formats side by side on one press.
