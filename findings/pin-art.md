# A page in pin art (`/pin-art/`)

Added 2026-12-23. Live text pushes thousands of metal pins out of a board, like the desk toy.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can each pin be its own object? | Yes. One texel holds the height of each pin, and one instanced draw call draws them all. They're drawn from the top row down, so no depth buffer is needed |
| Can you read it? | Down to 58 px type, with the pins 5 px apart. Small letters stood too tall and hid each other, so their height goes down with the type size |
| Can a finger push the pins too? | Yes. The pins get the whole line that the finger went along since the last frame, so a quick drag leaves no gaps |
| What if the words are too long? | The type gets smaller, down to 58 px, and past that the page says that the end is hidden |
| How fast is it? | 7.8 frames a second in the test browser at scale 3. 59 paints a second on Chrome 161, Android, at 1248 px wide, 2026-12-24 |
| Does it stop? | Yes, 40 s after the last input. 0 frames drawn at rest |

## Facts for the index

- Thousands of small objects can be placed by a texture that the page's picture is copied into, in one instanced draw call.

## Not verified

- Nothing left.

## Open ideas

- The camera as the hand.
- Coloured pins, from the colours of the page.
