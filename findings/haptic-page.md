# A page you feel (`/haptic-page/`)

Idea 35 of the "Ambitious HTML-in-canvas experiences" list. Measured in headless Chromium (the banner reports Chrome/159, software rendering, 412 px wide, touch through CDP) on 2026-12-23. Nothing here has been felt on a phone yet.

| Question | Result | Notes |
|---|---|---|
| Does the browser's hit test answer for the drawn page? | yes | Live check: `elementFromPoint()` at a drawn link, a drawn button and the first word of a drawn paragraph returns each of them. The page uses it on every step of the finger, with no map of its own. |
| Do word boxes from a Range sit on the drawn words? | yes | Live check: 4 word boxes, 783 dark pixels inside them and 0 in the 38 columns of gap between them. The relief bumps and the word pulses use those boxes. |
| Do pointer moves catch a thin edge on a quick swipe? | no, not alone | Live check: two samples 40 px apart miss a 2 px `<hr>`; walking the line between them in 2 px steps finds it. The page walks every pair of coalesced points that way. |
| Does `navigator.vibrate()` work before a tap? | no | Chrome blocks it and logs "Blocked call to navigator.vibrate because user hasn't tapped on the frame". A touch counts as activation only when the finger lifts, so the first drag is silent. The page asks for a tap first. |
| Do taps still press the controls with `touch-action: none` on the canvas? | yes | Tested by touch: Return, Bike and Buy ticket, and the ticket text changed. A drag over the canvas no longer scrolls the page, so there's a checkbox to turn feeling off. |
| A drag over the whole page | 100 pulses | One slow drag down and across the text called `navigator.vibrate()` 101 times with patterns from 3 to 14 ms (the edge click, words, link dots, the map's grain, the slider steps). |

## Things that bit

- The first version of the vibration check called `navigator.vibrate(1)` on load, which logs an error in Chrome before a tap. It now calls it only after one.
- A button's hum is `navigator.vibrate(2000)` renewed every 1.5 s and stopped with `navigator.vibrate(0)` when the finger leaves. Any other pattern replaces it, so an edge click inside a button cuts the hum short. Not felt yet.

## Not verified

- Everything you feel. Whether an 8 ms click is crisp and a 4 to 6 ms pulse can be felt at all depends on the phone's motor and Android's minimum vibration length.
- Whether pulses keep up with a fast finger: each call replaces the last, so pulses closer than their own length cut each other off.
- Paint speed on the phone: `haptic-page-perf` after two seconds of feeling.
- The sound fallback on a browser with no `navigator.vibrate()` (Safari).

## For the index

- `elementFromPoint()` answers for a drawn page that has its hit box, so drawn elements can drive haptics with no hit map of the page's own.
- `navigator.vibrate()` needs a tap first, and a touch only counts once it lifts.
- Pointer moves skip thin elements on a quick swipe; walking each segment in 2 px steps with the hit test catches a 2 px rule.

## Open ideas

- A braille line: cut the text into six-dot cells and pulse dots as the finger crosses them.
- Feel the edges of a drawn element as it moves under a still finger (a carousel, a scrolling list).
