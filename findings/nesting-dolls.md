# Russian dolls made of nested details (`/nesting-dolls/`)

Added 2026-12-25. Seven `<details>` elements inside each other, drawn as painted dolls that come apart.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can nested details be drawn as things inside each other? | Yes. The page counts how many are open from the outside in, and one number, the camera, sets the size, place and opening of every doll |
| Do touch and keys work? | Yes. Taps on a doll opened and shut her, and Enter on a focused summary did too |
| How fast is it on a phone? | 59 and 61 paints a second in Chrome 161 on Android, 1,248 px wide, reported by the page on 2026-12-25 |
| How fast is it? | About 8 frames a second at scale 3 while a doll opens |
| Does the page rest? | Yes, 22 seconds after the last touch. 0 frames drawn at rest |
| With reduced motion? | The dolls change with no movement |
| With no API? | The seven details show as plain HTML |

## Facts for the index

- A summary can have a hit box as big as the thing it opens, with the visible words in a small part of it.

## Not verified

- How a screen reader reads seven nested details.

## Open ideas

- Drag the lid off by hand.
- Rattle a shut doll by shaking the phone.
