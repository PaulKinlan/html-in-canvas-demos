# Walk into the DOM (`/walk-into-dom/`)

Idea 32 of the "Ambitious HTML-in-canvas experiences" list. Measured in Chromium 157 (headless shell, software rendering, 412 px wide, touch through CDP) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a room's children be moved out of their parent into the canvas and drawn one by one? | yes | `moveBefore()` into the canvas, then `drawable` on each child. Live check: an input keeps its typed value through the move and the label draws on its own. |
| Does an emptied parent with its children drawn at their layout offsets look like the whole parent? | yes, exactly | Live check: 0 of 22,660 pixels differ by more than 60. The parent's width and height are fixed before its children leave, or it collapses. |
| Do the moved children keep their look? | only with help | Inherited properties come from the canvas once a child leaves its parent, and a descendant selector such as `.order label` stops matching. 15 inherited properties are copied onto each child before the move; the page's CSS uses one class per rule. |
| Does a form still work when its controls are spread over the canvas? | only with the `form` attribute | A control moved out of its `<form>` has no form owner: its submit button does nothing and its radios leave their group. Setting `form="<id>"` on every control that had an owner keeps submission, `FormData` and the radio group. Live check reads `button.form` before, after and with the attribute. |
| Can only the current room be live? | yes | Rooms above you keep their emptied elements as inert canvas children with their hit boxes moved away. Live check: an inert undrawn child gets no `elementFromPoint()` at its layout box. |
| Do panels on the back wall take presses in perspective? | yes | Each child has a 4 by 4 `canvasTransform`, the same matrix as the shader. Tested by touch: walk up to the form, type a name, choose a radio, submit. |
| Back and forward buttons | yes | `history.pushState()` on each room entered. Back steps out, forward walks back in to the same child. |

## Things that bit

- An animation that finished inside a `paint` event and then moved elements in its promise callback did it in the event's microtasks. The next step now waits for a `setTimeout`.
- The last paint of an animation ran while the walk was still marked busy, so the new room never got its hit boxes until something else repainted. One more `requestPaint()` after the walk ends fixes it.
- My submit handler looked for the form with `closest('.site')`, but by then the form was itself a child of the canvas.
- Text nodes can't be drawn on their own. Entering a `<label>` leaves its words behind in the emptied label. The floor sign names the text nodes it can't hang.

## Not verified

- Speed on the phone: `walk-into-dom-perf` report after 2.5 seconds of walking.
- How the panels read at the phone's real size and density. The overview panels are small on a 412 px screen, which is why a first tap walks up to a panel and only the second presses anything in it.

## For the index

- `moveBefore()` can lift a drawn element's children into the canvas as separate drawable children and put them back, keeping input state (Chromium 157).
- A control moved out of its form loses its form owner. The `form` attribute keeps submission and radio groups working while it lives elsewhere in the canvas.

## Open ideas

- Side walls for rooms with many children, and a drag to turn and look at them.
- Walk into the page you're reading instead of a bakery page, `<body>` first.
