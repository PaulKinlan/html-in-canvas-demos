# A handbell choir (`/handbells/`)

Added 2026-12-23. The chorus of Jingle Bells on a sheet drawn by a canvas, a light that moves over the syllables, and five handbells whose handles are buttons. The brass, the swing and the rings are drawn by the canvas. Several phones can start together off the wall clock.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at device scale 2, started with `--autoplay-policy=no-user-gesture-required`.

| Question | Result |
|---|---|
| Can the light find each syllable inside the drawn sheet? | Yes. Each syllable is a `span`, and its `getBoundingClientRect()` less the sheet's gives its place inside the sheet's box. The canvas draws the light there plus where it draws the sheet |
| How long does a press take to reach the script? | 16.8 ms from `event.timeStamp` to the `pointerdown` listener for a Playwright mouse press, 0.1 ms for a dispatched event in the live check |
| What latency does Web Audio report? | 10 ms `baseLatency` and 32 ms `outputLatency` with `latencyHint: 'interactive'`. There's no sound device in headless, so these aren't real numbers |
| Can you keep time? | Six presses of the E bell, each made when the page's clock said the note was due, were on average 21 ms late by the page's own measure |
| Do the page's two clocks agree? | `Date.now()` and `performance.timeOrigin + performance.now()` differed by 0.2 ms |

## Facts for the index

- The bells ring on `pointerdown`, not `click`. On a phone a touch activates the page only when the finger lifts (found on `/cracker/`), so the bells are silent until Start or one lifted finger.

## Second check, 2026-12-23

By simulated touch at 412 px in headless Chromium 159. Fixed:

- A press on the brass did nothing. Only the handle is a button, and the brass under it is the bigger part. A `pointerdown` on the canvas now rings the bell whose brass is there.
- A finger that slid down a bell scrolled the page (75 px). The handles are `touch-action: none` now. A slide on the brass still scrolls.
- There was no way to stop the song. Start turns into Stop while it plays.
- "Four beats to count in." stayed up for the whole song.
- Ctrl+C, and the other shortcuts on C to G, rang a bell.
- A click with no pointer, which is what a screen reader sends, rang nothing.

## Not verified

- Latency on Paul's phone. The page shows the press-to-script delay and the reported audio latency after each press, and sends `handbells-latency` after eight presses in time.
- Two or more phones together. They start at the next 8-second mark of each phone's own clock, so they're as close as their clocks are. Not measured.
- How it sounds. No sound in headless.

## Open ideas

- Measure the real delay from press to sound with the microphone: press a bell next to the phone and time the click it hears.
- Share the start time over the `/remote/` connection instead of the wall clock.
