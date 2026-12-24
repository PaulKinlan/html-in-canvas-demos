# Words in falling dominoes (`/domino-type/`)

Added 2026-12-24. Live text painted across over 800 dominoes, which knock each other over.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can a picture of live text be split over many solid things and come together when they land? | Yes. Each spot on a face is painted with what will be under it once the domino has come to rest |
| Do they knock each other over, or is it an animation? | They do it themselves. A push on the first of 40 takes 1.3 s to reach the last one, and they come to rest at 64 degrees (live check) |
| What went wrong? | A falling domino moved the next one at once, so a whole row went over in about 0.2 s. Now it can only go as fast as the next one gets out of its way |
| What about the thin top edges once they are down? | They showed as stripes in another colour, so they take on the colours of the face as they fall |
| What if the words are too long? | The type gets smaller, down to 58 px, and past that the page says that the end is hidden |
| How fast is it? | 8.0 frames a second in the test browser at scale 3 while they fall. 59 paints a second on a Chrome 159 device, at 960 px wide, 2026-12-24 |
| Does it stop? | Yes, as soon as they do. 0 frames drawn at rest |

## Facts for the index

- `lib/instances.js` draws many copies of one shape, and gives them depth and smooth edges with a multisampled target.

## Not verified

- Speed on a phone. The page sends `domino-type-perf` after 2.5 seconds.

## Open ideas

- A spiral of them.
- One domino that sets off something else on the page.
