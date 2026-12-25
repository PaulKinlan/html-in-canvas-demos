# The battery in this device as a candle (`/battery-candle/`)

Added 2026-12-25. A candle as tall as the battery is full, from the Battery Status API. Its flame is the only light on the page.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Can a page read the battery? | Yes. `navigator.getBattery()` answered with a level and `charging` |
| Is it one object? | Yes. Two calls gave the same one |
| How fast is it? | 10 frames a second at 412 px, 15 at 320 px |
| Does the page rest? | Yes, once the candle's out and the smoke's gone. It draws all the time while it's lit |

## Facts for the index

- Two calls to `getBattery()` give the same `BatteryManager`, so one set of listeners is enough.

## Not verified

- A real battery that's draining, and plugging a real phone in.
- Speed on a phone. The page sends `battery-candle-perf` after 2.5 seconds.

## Open ideas

- Blow into the microphone to put it out.
- Pins in the wax that drop at 75, 50 and 25%, like a candle clock.
