# A form written on a misted window (`/misted-window/`)

Added 2026-12-23. The words of a live form are wiped out of the mist on a window, with a city at night behind it. Drips start at the bottoms of the letters.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can the form's ink wipe the mist? | Yes. The mist is a texture, and the ink is taken off it at every step. A deleted word fades over several seconds because the mist comes back slowly |
| Can drips find the letters without a list? | Yes. An unused drop tests one random spot at each step for ink with none 5 px below it |
| Can part of one canvas scroll and part of it be drawn on? | Yes. An empty box inside the drawable form has `touch-action: none`. A diagonal touch drag on it cleared about 4,500 of the mist's texels and the page didn't scroll |
| Can a quick stroke be lost? | It was, when it started and finished between two frames. Every point is now queued |
| Does it stop? | Yes, 30 s after the last input. 0 frames drawn at rest. With reduced motion it's shown after ten seconds of rain and nothing runs |

## Facts for the index

- `touch-action` on an element inside a drawable element works by touch (Chromium 157), so an empty box in the form can take a drawing finger.
- Mipmaps of a scene drawn once each frame are enough for misted glass. No blur passes.

## Not verified

- Touch on a phone, beyond opening the page. The speed is known: 56 paints a second on my phone (Chrome 161, Android, 2026-12-23).
