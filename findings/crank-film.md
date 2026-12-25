# A scroller that turns a film machine (`/crank-film/`)

Added 2026-12-25. A horizontal scroller with snap points turns a mutoscope with 16 cards of a galloping horse.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can native scrolling drive something that isn't a page? | Yes. `scrollLeft` gives the card and how far it's fallen |
| Does scroll snap work in a canvas? | Yes. A drag let go between two cards settled on a whole card, and `scrollsnapchange` updated the label |
| Does it run out? | No. It's 24 turns long and jumps by whole turns to the middle after `scrollend` |
| Do keys work? | Yes. The right arrow moved it on by one card |
| Does the page still scroll? | Yes, from an upward swipe on the scroller |
| How fast is it on a phone? | 108 and 117 paints a second in Chrome 161 on Android, 1,248 px wide, reported by the page on 2026-12-25 |
| How fast is it? | About 14 frames a second at scale 3 while it's running |
| Does the page rest? | Yes. 0 frames drawn at rest |
| With reduced motion? | The cards change with no fall |

## Facts for the index

- A drawable scroller with an empty, wide child is a ready-made input with momentum, snapping and keys.

## Not verified

- The momentum after a flick. Touches sent by the test script don't make one.
- The sound and the vibration.

## Open ideas

- Other reels, such as a web page that changes one frame at a time.
- Record 16 frames from the camera.
