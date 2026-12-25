# Words in sequins you can stroke (`/sequin-type/`)

Added 2026-12-24. Live text on a cloth of two-sided sequins.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| How does a sequin know if it's part of a letter? | It reads nine spots of the heading's texture in the vertex shader, every frame. There's no copy of the words in the script |
| Can you draw on it? | Yes. A stroke up turns them over and a stroke down turns them back. The page doesn't scroll |
| Can you read small type? | At 62 px, yes, because the sequins shrink with the type, down to 9 px. There were 6,570 of them then |
| Are there any holes? | Not in 1,000 places on a cloth 480 by 640 px with the smallest sequins (live check). The first version ran out at that size, and the rows at the top were missing |
| What if the words are too long? | The type gets smaller, down to 58 px, and past that the page says that the end is hidden |
| How fast is it on a phone? | 73 paints a second in Chrome 161 on Android, 1,248 px wide, reported by the page on 2026-12-24 |
| How fast is it? | 7.8 frames a second in the test browser at scale 3 |
| Does it stop? | Yes, 25 s after the last input. 0 frames drawn at rest |
| With reduced motion? | The cloth keeps still, and the sequins turn at once |

## Facts for the index

- A vertex shader can read an element's texture, so instances can take their colour from live text with no readback.

## Not verified


## Open ideas

- Light that moves when you tilt the phone.
