# A music box that plays your words (`/music-box/`)

Added 2026-12-23. The heading goes round a brass drum as pins, and the pins pluck a steel comb with 17 teeth.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can the shape of live text be the notes of a tune? | Yes. The element's texture is brought down to a grid of 34 by 30, read back once for each edit. A tooth is plucked at the end of a run of pins, and at most five sound at once |
| Can text that's wrapped round a turning drum still be edited? | Yes, by bringing the drum round to face the reader when the heading gets focus. The curve then puts the words within about 6 px of their layout |
| Does the drum turn by touch? | Yes: a drag up on it turned it 201 px and plucked 15 notes, and the page didn't scroll. A tap focused the heading |
| How fast is it on a phone? | 59 paints a second on Chrome 161, Android, at 1248 px wide, 2026-12-23 |
| What if the words are too long? | The type gets smaller, down to 48 px, and past that the page says that the end is hidden |
| Does it stop? | Yes. The spring runs for 40 s, and after that 0 frames are drawn |

## Facts for the index

- An element can be drawn on a surface that moves and still take typing, if focus brings the surface back to where layout has the element.

## Not verified

- The sound. Nobody has listened to it: the test browser has no speakers.

## Open ideas

- Print the tune as a strip of punched card that can be shared.
