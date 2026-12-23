# A mirror ball that reflects the page (`/mirror-ball/`)

Added 2026-12-23. A live form is in the room with a turning ball, and each small mirror on it reflects a piece of the form's picture.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can one live form show in hundreds of mirrors? | Yes. The form's texture is sent once for each paint, and each mirror reads it with the slope at its own middle. There aren't any triangles |
| Do the spots of light need a light each? | No. For a place on the curtain, the direction halfway between the lamp and the place says which mirror would send light there. That's one lookup for each lamp |
| Does the picture in the mirrors follow an edit? | Yes. Typing in the form raises a paint event that names the form (live check) |
| What if the words are too long? | The type gets smaller, down to 40 px, and past that the page says that the end is hidden |
| How fast is it? | 10.3 frames a second in the test browser at scale 3 |
| Does it stop? | Yes. 0 frames drawn at rest |

## Facts for the index

- A set of flat mirrors on a sphere can be run backwards: from a place on the wall to the one mirror that could light it.

## Not verified

- Speed on a phone. On a device with Chrome 159 it drew 60 paints a second at 960 px wide, 2026-12-23. The page sends `mirror-ball-perf` after 2.5 seconds.

## Open ideas

- A lamp you can carry about.
- Real words in the spots, by focusing the form through each mirror.
