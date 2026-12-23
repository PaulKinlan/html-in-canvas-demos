# Pull a Christmas cracker (`/cracker/`)

Added 2026-12-23. A Christmas cracker whose paper is an HTML element. Two fingers pull its ends apart until it bangs, and a paper crown (editable), a joke (selectable text) and a toy (a button: a spinning top, a die or a whistle) fall out. They're inert in the air and live once they land.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Can two touches on one canvas be followed as two ends of one object? | Yes. Two touch pointers with ids 5 and 6 sent to the canvas took one end each and stretched the cracker to its snapping point. The live check follows two pointers on a fixture by `pointerId` |
| Does one pointer work? | Yes. With a mouse on the right end, the left end springs back to its place and the cracker stretches against it until it snaps |
| Does `inert` keep a drawn element out of hit testing, and does taking it off make it work? | Yes. With `inert`, `elementFromPoint()` at the button's middle gave the canvas. Without it, the button. After landing, `elementFromPoint()` at the drawn middles of the toy, the crown and the joke gave each of them, typing on the crown worked, and clicking the toy spun the top, rolled the die and blew the whistle |
| Can the canvas be copied into a plain canvas inside its own `paint` handler? | Yes. A red element drawn, copied with `drawImage()` and cleared in the same handler left the copy red and the canvas empty. The cracker's halves are built from that copy in 2 px strips |
| Can a child of a drawable canvas be placed with CSS? | No. `position: absolute` computes to `static`, and margins and `left`/`top` made no difference. Every child had its box at 0, 0 of the canvas, so the places are set in the script |
| Does changing the die's number raise a paint event for it? | Yes, one element named in `changedElements` |
| Can the joke be selected? | Yes. A `Range` over a drawn paragraph reads back as the text |

| Does the bang sound on time on a phone? | Not the first one. On Paul's phone (Chrome 161, Android, 2026-12-23) the sound came late and `navigator.vibrate()` was refused: "Blocked call to navigator.vibrate because user hasn't tapped on the frame or any embedded frame yet". A touch activates the page on `pointerup`, and the first tug bangs before any finger is lifted. Sound now starts on the first lifted finger, and a bang before that is silent rather than late, with a note in the status line |
| Can it be broken from its far ends on a narrow screen? | Not at first: at 412 px wide there was room for a stretch of 90 px with two fingers and 58 with one, and it needed 70 to 120. The pull it needs is now at most three quarters of the room the held fingers have |
| Speed on a phone | 59 paints a second after the bang on Paul's phone (`cracker-perf`, 2026-12-23) |

## Facts for the index

- A touch activates the page on `pointerup`, not `pointerdown`. A gesture that does its thing mid-drag (a tug, a swipe) on a fresh page can't start Web Audio or call `navigator.vibrate()` (Chrome 161, Android).

- Every direct child of a drawable canvas is laid out at the canvas's top left corner (Chromium 157). `position: absolute` computes to `static` there (also found on `/date-pickers/`), and margins don't move it.
- An element with `inert` is still drawn by `drawElementImage()`, and hit testing passes through it to the canvas.

## Not verified

- Two real fingers on a phone, and whether a sideways pull with `touch-action: pan-y` ever starts a scroll instead. Needs Paul's phone.
- `navigator.vibrate()` after the page has been activated.
- That the second bang is on time on the phone.

## Open ideas

- Two phones, one end each, over the `/remote/` connection.
- Tilt the toy and crown with the phone's motion sensor.
