# Words in a nebula (`/nebula-type/`)

Added 2026-12-23. The words are glowing gas with a real depth, in front of painted dust, with stars lit inside the letters.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can live text be a volume you look into? | Yes. The distance to the ink is bent by 3D noise and followed for 22 steps, at 0.62 pixels per CSS pixel. Dragging leans the line that each pixel follows |
| How do the stars get inside the letters? | The picture's brought down to a quarter of a pixel per CSS pixel and read back once for each edit. A star goes in a letter, as far from the others as it can get (live check) |
| Do small letters still show? | At first they nearly disappeared, because the soft edge was as wide as the stroke. Measuring the distance in strokes and not in pixels fixed it |
| What if the words are too long? | The type gets smaller, down to 50 px, and past that the page says that the end is hidden |
| How fast is it? | 5.3 frames a second in the test browser at scale 3, and 6.7 once the gas was worked out for every other frame and skipped more than 78 px from a letter. With no gas at all it was 11.5 |
| Does it stop? | Yes, 45 s after the last input. 0 frames drawn at rest |

## Facts for the index

- An effect with a soft edge should measure its distances in strokes, so that it works at every type size.

## Not verified

- Speed on a phone. On a device with Chrome 159 it drew 59 paints a second at 960 px wide, 2026-12-23. The page sends `nebula-type-perf` after 2.5 seconds.
- If the gas at half the frame rate shows as a stutter on a phone.

## Open ideas

- Red and blue glasses, since it already has depth.
- Tilting the phone to lean the view.
