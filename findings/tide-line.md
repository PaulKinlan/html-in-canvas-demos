# Words on a beach, until the tide comes in (`/tide-line/`)

Added 2026-12-23. A live heading is dug into sand, and waves wear it away.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can live text wear away without the element changing? | Yes. A texture holds the height of the sand, and water smooths that. The element keeps its text and can still be focused and edited |
| Can an edit touch only what changed? | Yes. The texture also holds the height the form asked for last time. Where the new one is different, or something within 7 px is, it's dug again. Taking away the difference on its own left ridges where a worn letter had been |
| Can a finger draw in the sand too? | Yes, with a sideways drag. The page doesn't scroll once it has started |
| Is the water a simulation? | No. Two lines run up and slide back in turn. The foam, the wet sand and the wear are kept from frame to frame |
| Does it stop? | Yes, 45 s after the last input. With reduced motion it's a still picture |

## Facts for the index

- Keep the last picture an element asked for next to a simulation's state. Then an edit can be told apart from what the simulation did.

## Not verified

- Speed on a phone. The page sends `tide-line-perf` after 2.5 seconds.

## Open ideas

- The real tide at the reader's nearest beach.
- Footprints from anyone else who has the page open.
