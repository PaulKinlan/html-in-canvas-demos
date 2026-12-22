# A page in heat-sensitive ink (`/body-heat/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can two live pages share one place, with script picking which takes a press? | yes | The one placed last with `updateElementGeometry()` wins. |
| Is `pointerdown` early enough to choose? | yes, by touch | Real touch: the same point pressed the top page's button when cold and ticked the lower page's checkbox when warm. |
| Does `elementFromPoint()` follow in the same task? | yes | After an attribute toggle on both elements. |
| Can a field be reached while it's hidden? | yes | Shift and Tab moved from the top page to the lower one, and the focused field warmed to 35 degrees. |
| What does the heat cost? | 18 ms of script for a second of heat | 95 by 155 cells, 4 ms steps, in the test browser. |

## Things that bit

- A press on a control has to add less heat than a press on bare ink, or the control goes clear while it's held.
- Cooling is exponential, so "still changing" lasted most of a minute with nothing to see. The loop now stops once the whole sheet is below the temperature where the ink starts to turn.
- With no `user-select: none`, a drag that starts on bare ink put a caret in the nearest editable heading.

## Not verified

- Speed on the phone: `body-heat-perf` report after 2.5 seconds of warmth.
- Several fingers at once. Each pointer is its own heat source, but the test browser only pressed one at a time.

## For the index

- Overlapping drawable elements can hand presses to each other by the point: choose in `pointerdown`, place the winner last, toggle an attribute (Chromium 157).

## Open ideas

- Print the ink on three pages, each with its own temperature.
