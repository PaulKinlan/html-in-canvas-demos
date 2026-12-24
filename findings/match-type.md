# Words made of matches (`/match-type/`)

Added 2026-12-24. Live text is a crowd of matches, and the fire goes from one to the next.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Does one match light a whole word? | Yes. In a strip 300 px long, one match lit all 225, in 8.4 s (live check) |
| Can it get across a gap? | Across the space between two letters, yes. Not across 24 px. With a reach of 15 px it couldn't get from the o to the t in "Hot", and with 19 px it could |
| Can you type while it burns? | Yes. At first that put the fire out, because the heading's centred and every match moved. Now a new match takes over from the closest old one. In the live check 92 were burning before a move and 88 after |
| How many matches are there? | 847 for the words it starts with. The most it can have is 2,600 |
| What if the words are too long? | The type gets smaller, down to 58 px, and past that the page says that the end is hidden |
| How fast is it? | 4.7 frames a second in the test browser at scale 3, while it's burning. Timed pass by pass, the drawing was about 35% of that; I didn't find out what the rest was |
| Does it stop? | Yes, when the last flame and its smoke have gone |
| With reduced motion? | Nothing lights by itself. When you light them, they go straight to burnt, with no flames |

## Facts for the index

- Text that's centred moves when you type, so state that belongs to a place should be matched by distance and not by a grid cell.

## Not verified

- Speed on a phone. The page sends `match-type-perf` after 2.5 seconds of moving.

## Open ideas

- Wind, from tilting the phone.
- A bucket of water.
