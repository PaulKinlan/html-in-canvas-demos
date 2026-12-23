# Impossible tower (`/impossible-tower/`)

Idea 23, "Impossible architecture", from the ambitious experiences list. Results measured in headless Chromium 159.0.8154 (C159) in the cloud container on 2026-12-23. Nothing here has been run on the phone yet.

## Questions and results

| Question | Result | How it was found |
|---|---|---|
| Can a hit region depend on the view? | Yes. While the walkways are apart, the send sign is drawn at 55% alpha, then parked with `updateElementGeometry()` on a 0.001 scale point, and the button is `disabled`. `elementFromPoint()` at the middle of the drawn sign returned the canvas. After a quarter turn joined the walkways, the same probe returned the button, and the button was enabled. | Playwright script, measured |
| Does the next draw bring a parked hit region back? | Yes. | Live checks 2 and 3, measured |
| Is the illusion exact? | Yes. In the page's own projection, the block after the end of walkway A and the start of walkway B are 0.000 px apart on screen when joined and 240 px apart after a quarter turn. | Live check 1, worked out with the page's `project()` |
| Can one form be split across several drawable children? | Yes, with `display: contents` on the `<form>`, which is the canvas's child. Each sign (a `label` or `div` inside the form) was drawn on its own with `drawElementImage()`. `form.elements` lists the two inputs and the button, and a click on the button fired the form's submit event. | Playwright script, measured |
| Does a disabled submit button stay out of the way? | Yes. A click on it gave 0 submit events. | Live check 4, measured |
| Does the figure respect the view? | Yes. The step from A5 to B0 is only taken while the view is joined; turning the tower while it was walking to B2 stopped the figure at A5. | Playwright script, measured |

## Things that bit

- The first layout was too big for 380 px: at a quarter turn half the structure was off the canvas. The unit is now `W / 16.5`, and the signs are kept inside the canvas with their posts leaning to reach them.
- The name sign and the wish sign covered each other two blocks apart. Walkway A is six blocks long, the signs are three blocks apart, and the name sign stands on a taller post.
- Text on the signs at 0.72 scale needed a 16 px base font to stay readable.

## Not verified

- Dragging to turn by touch. A sideways mouse drag turned the tower and settled on the joined view in C159. A vertical drag scrolls the page (`touch-action: pan-y`), so only sideways drags turn the tower. The two buttons are there for when that doesn't work.
- TalkBack: the canvas is described by the status line, which says whether the walkways meet.

## For the index

- Hit testing: parking a hit region and disabling the control together makes an element reachable only from one view. (Hit testing)
- Forms: `display: contents` on a form that is a canvas child lets its parts be drawn as separate drawable children. (Forms)
