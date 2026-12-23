# Light the lanterns, then read them as a form (`/play-read/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone or with a screen reader.

Idea 74 ("Play the page, then read it") in the ambitious experiences list. The question is whether one document can be a game by sight and a form to a screen reader, with progress shared because they're the same elements.

| Question | Result | Notes |
|---|---|---|
| A label drawn at alpha 0 into a 52 by 58 square, tapped in the middle | the tap lands on the label's text and ticks its checkbox | Live check. |
| `box.labels` and `box.form` for a checkbox in a drawable label inside a canvas inside a form | the label's text, and the outer form | Live check. |
| A touch tap on a lantern on the pier | that checkbox and its 4 neighbours changed, status line updated | Scripted run, touch emulation. |
| Space on a focused checkbox in the game view | same `change` event, neighbours switched | Scripted run. |
| A touch tap on a row in the form view, after playing | the same checkbox toggled; the rows showed what had been lit on the pier | Scripted run. |
| No API | the canvas's children show as a plain form | |

## How it's built

- Sixteen `label` elements, each with a checkbox, are the drawable children of a canvas inside a form.
- Game view: each label is drawn at alpha 0 into a 40 by 70 box over its lantern, so its hit region covers the lantern. The boxes don't overlap.
- Form view: each label is drawn at its own size in a two column list. The switch moves each box from one place to the other over about half a second.
- The game listens for `change` only, so a tap, a label click and Space all go through one handler.
- The still parts of the harbour (sky, moon, far shore, sea, deck and pilings) are drawn once per size into a plain canvas and copied each frame. Lantern light, the pools on the deck and the reflections are added with `lighter` compositing. Solving it sends up a sky lantern from each post.
- The shimmer on the water runs a frame loop only in the game view while a lantern is lit. The form view stops painting at rest.

## Not verified

- How TalkBack and a desktop screen reader read the lanterns in the game view, and whether the status `output` is announced on each move.
- Whether the browser's own focus ring is visible on the pier (the page draws its own ring round the focused lantern).

## For the index

- A drawable label drawn at alpha 0 into any box makes that box a working control: the game's hit targets are the form's labels. (Accessibility)
