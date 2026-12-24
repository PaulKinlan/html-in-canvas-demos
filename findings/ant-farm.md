# Ants that dig your words (`/ant-farm/`)

Added 2026-12-24. Live text is a set of tunnels that ants dig a bite at a time.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can a crowd find its way to live text? | Yes. A path search joins the letters to the way in with passages, and says how far every square is from the top. Every square can be reached (live check) |
| Is the digging real? | Yes. A square is only open once an ant has got there and taken a bite. An ant claims its square first, so two don't go for the same one. A bite never opens sand on the far side of a wall, so every open square joins up with the way in (live check) |
| What happens when the text changes? | Squares that are still needed stay dug, and the rest fill in. Ants on their way down turn round |
| What if the words are too long? | The type gets smaller, down to 50 px, and past that the page says that the end is hidden |
| How fast is it? | 7.7 frames a second in the test browser at scale 3. 57 paints a second on Chrome 161, Android, at 1248 px wide, 2026-12-24 |
| Does it stop? | Yes, 60 s after the last input, or up to 180 s if there's still digging to do. 0 frames drawn at rest |

## Facts for the index

- Letters that don't touch can be joined for a walker by looking for the nearest one again and again from everything that's joined already.

## Not verified

- Nothing left.

## Open ideas

- A queen, eggs, and a store of leaves.
- Ants that carry the punctuation.
