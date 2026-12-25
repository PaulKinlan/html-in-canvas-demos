# A record that plays a page's animations (`/record-deck/`)

Added 2026-12-25. A record on a turntable sets the `currentTime` of every CSS animation on a small page, its sleeve.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a hand be the clock for CSS animations? | Yes. A touch drag of 5 radians backwards put all 17 paused animations back by 1.4 seconds |
| Does the picture in the canvas keep up? | Yes. Setting `currentTime` raises `paint` with the sleeve in `changedElements`, and it's uploaded again |
| Does the motor come back? | Yes. It was back at full speed 3.5 seconds after letting go |
| How fast is it? | About 15 frames a second at scale 3 |
| Does the page rest? | Yes, 24 seconds after it starts or 45 seconds after the last touch. 0 frames drawn after Stop |
| With reduced motion? | It doesn't start by itself. Play and turning the record still work |
| Without the API? | The sleeve's shown as plain HTML and Play, Stop, 33 and 45 set `playbackRate` on its animations |

## Facts for the index

- `getAnimations({ subtree: true })` on a drawable element, with each one paused and given a `currentTime`, scrubs what the canvas draws in both directions.
- `AudioBufferSourceNode.playbackRate` below zero isn't used here. A reversed copy of the buffer is, and the two are swapped when the direction changes.

## Not verified

- Speed on a phone. The page sends `record-deck-perf` after 2.5 seconds.
- The sound. The tune's been checked for silence, clipping and gaps in the numbers, and nobody's listened to it or to a scratch.

## Open ideas

- Scratch a page you give it, by its address.
- Two decks with a crossfader between two pages.
