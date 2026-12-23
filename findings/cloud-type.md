# Words made of cloud (`/cloud-type/`)

Added 2026-12-23. A live heading is a volume of cloud with the sun shining through it, over fields that its shadow falls on.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can live text be a volume that light goes through? | Yes. A distance map of the ink says where cloud can be, noise takes bites out of it, and each pixel takes 22 steps with 4 more towards the sun |
| Can one word grow into the next? | Yes, by easing the old distance map into the new one. Half way between two maps is still a shape with an edge, so nothing fades |
| Is there a 3D texture? | No. The noise is 64 slices laid out in one 512 by 512 texture, made once. Two reads give one value |
| Does it work by touch? | Yes: a sideways drag blows a gap that fills again in about six seconds. Typing, the range and the button work |
| What if the words are too long? | The type gets smaller, down to 44 px, and the last line can sink behind the hills because the clouds are drawn before them. Past that the page says that the end is hidden. Paul found the first version cut them off in a straight line and drew the rest flat on the fields |
| How fast is it on a phone? | 31 paints a second on Chrome 161, Android, at 1248 px wide, 2026-12-23. After that the fields were drawn once, the thin cloud at half size, and the big cloud at 0.7 pixels per CSS pixel where it was 0.8. In the test browser at scale 3 that went from 4.2 to 6.8 frames a second, and on the phone to 64 paints a second, 2026-12-23 |
| Does it stop? | Yes, 40 s after the last input. 0 frames drawn at rest. With reduced motion the clouds don't drift |

## Facts for the index

- Two distance maps of an element, before and after an edit, can be mixed to morph one word into another.

## Not verified

- Nothing left.

## Open ideas

- Lightning inside the letters, slow enough to be safe.
- The real weather where the reader is.
