# A select that's a vending machine (`/vending-select/`)

Added 2026-12-25. Nine options are packets on three shelves, and buying one drops it into a tray.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a select's options run out? | Yes. The last sale sets `disabled` on the option |
| Can you press a packet as well? | Yes. A tap on one set the select to it |
| Do the packets come from HTML? | Yes. Each is one button's picture, used for the shelf, the fall and the tray |
| How fast is it? | About 8 frames a second at scale 3 while a packet falls |
| Does the page rest? | Yes. 0 frames drawn at rest |
| With reduced motion? | A packet goes straight to the tray |

## Facts for the index

- A picture of one element can be drawn many times in different places, from one upload.

## Not verified

- Speed on a phone. The page sends `vending-select-perf` after 2.5 seconds.
- How a disabled option looks in Android's own select menu.

## Open ideas

- Shake the phone when a packet sticks.
- Pay with coins you drag into a slot.
