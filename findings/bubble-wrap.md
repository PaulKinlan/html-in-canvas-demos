# Bubble wrap over your words (`/bubble-wrap/`)

Added 2026-12-24. A live poster under a sheet of bubbles that bend it, and that you can pop.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can you type under it? | Yes. The words and the caret are both bent by the bubbles |
| Does a swipe miss any? | A finger's path is cut into steps of 6 px. In the live check it goes over all 13 bubbles in a row |
| How many bubbles are there? | 266 at the size it starts with |
| Can you read small type through it? | At 50 px the letters were hard to read, so the bubbles bend less as the type gets smaller |
| What if the words are too long? | The type gets smaller, down to 50 px, and past that the page says that the end is hidden |
| How fast is it? | About 11 frames a second while swiping, in the test browser at scale 2 |
| Does it stop? | Yes. It only draws while something's changing. 0 frames drawn at rest |
| Does it vibrate? | Chrome 161 on Android blocked `navigator.vibrate()` during the first touch, and reported an intervention. A touch only counts as the user doing something when it ends. The page now asks `navigator.userActivation.hasBeenActive` first, and drops sounds until the audio is running |

## Facts for the index

- `pointerdown` and `pointermove` from a first touch don't allow vibration, so check `navigator.userActivation` before calling it.
- One texel for each lens is enough state for a whole sheet of them. A pop is one number.

## Not verified

- Speed on a phone. The page sends `bubble-wrap-perf` after 2.5 seconds of moving.
- The sound of a pop, the vibration, and popping with more than one finger.

## Open ideas

- Bubbles that slowly go down by themselves.
