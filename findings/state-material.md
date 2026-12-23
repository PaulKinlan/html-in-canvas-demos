# Form fields whose state is a material (`/state-material/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

Idea 65 ("State as material") in the ambitious experiences list. The question is whether a field's real state can change the field's own picture, not only an outline round it, while it stays usable.

| Question | Result | Notes |
|---|---|---|
| `ctx.filter = 'blur(3px)'` on `drawElementImage()` | applies: the largest step between neighbouring pixels' alpha fell from 255 to 31 | Live check. |
| A field drawn with `blur(2px) saturate(0.3)` | takes the press at its place | Live check. |
| Pieces of a `drawImage()` copy of the field drawn over it, pushed apart | the field underneath still takes the press | Live check. |
| Invalid email left, password valid, postcode focused, company enabled then submit | email cracked with the browser's message, password sealed, postcode warm then cracked on submit, company thawed then cracked | Scripted run, screenshots. |
| Children of a drawable canvas | each is laid out from the canvas's top left (all four fields had the same `offsetTop`) | Seen while building. The column is stacked by the paint. |
| No API | plain form, usual states | |

## Things that bit

- My first paint used each field's `offsetTop` and drew all four on top of each other: every child of a drawable canvas is laid out from the canvas's origin.
- The first crack pattern left the field's corners empty, because the wedges ended where the crack lines ended. Each line now carries on past the edge.
- The company field held its own checkbox, so `querySelector('input')` found the checkbox, and the field was judged by the checkbox's validity. The checkbox is now its own element above the field, which also keeps it out of the frost.

## Not verified

- Frame rate on the phone while the focused field shimmers (about 30 `drawImage()` strips per frame) and while a crack is drawn (seven clipped draws).
- How the cracked field reads with a screen reader. The message is real text with `aria-live`, but that wasn't tried with TalkBack.

## For the index

- Each child of a drawable canvas is laid out from the canvas's top left; the page places them. (Layout)
- `ctx.filter` applies to `drawElementImage()` and doesn't change the hit region. (2D drawing)

## Fixed after review (2026-12-23)

- After a submit, ticking the company box said the field was thawing while it was already cracked with no message. A field that has just been switched on is now untouched again, so it thaws first and cracks only after it's been left empty or wrong.
