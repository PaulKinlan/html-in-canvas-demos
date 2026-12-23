# The DOM as the level (`/dom-level/`)

Added 2026-12-23. An HTML page of sections, headings, paragraphs, links and forms is built into a 3D level: sections are rooms, links are doors, headings are signs, forms are barred doors that open when the form is valid. The page's own elements hang on the walls in one WebGL 2 context and still work. "Read it as text" moves the same nodes out of the canvas and shows one room at a time. Idea 44 in the ambitious experiences list.

Measured in the test browser, Chromium headless with software rendering (the user agent says Chrome/159), 2026-12-23, 412 px wide at device scale 2, by the page's live checks and a Playwright script that pressed and typed on the drawn elements.

| Question | Result | Reason |
|---|---|---|
| Can a link drawn on a wall in perspective be pressed? | measured: yes | The draw matrix with the element's size divided out goes to `updateElementGeometry()`. `getBoundingClientRect()` of the link then matched where it was drawn, and a real mouse click at its middle walked through the door |
| Can you type into a form drawn on a wall and send it? | measured: yes | Clicking the drawn input focused it, typing filled it, and the drawn button sent the form. A valid form lifted the bars and walked you through |
| Where does the browser put the validation bubble for an invalid input drawn at an angle? | measured: beside the drawn input | `reportValidity()` (and the browser's own check when the button is pressed) pointed its bubble at the input's drawn position, not its layout position at the top of the canvas. The bubble follows the geometry set by `updateElementGeometry()` |
| Does an invalid form fire `submit`? | measured: no | The browser blocks it and shows its bubble. The page listens for `invalid` to say the same thing in its status line |
| Can the sections stay sections inside the canvas? | measured: no | Only a direct child of the canvas is drawn whole (see `/keycaps/`). The builder moves each heading, note, link and form into the canvas in document order. The headings still split the page into rooms for a screen reader |
| Does tabbing go through the rooms in order? | measured: yes | The pieces stay in document order, so focus goes room by room. In a hidden copy of the page, focusing each of 17 controls in turn put you in that control's room every time |
| Does renaming a heading redraw its sign? | measured: yes | On a 2D fixture, changing the heading's text raised a paint event that named it. The game uploads only the elements a paint event names, and rebuilds the wall layout when a size changes |
| Can stone and live elements share one context? | measured: yes | ElementGL makes the context and draws the elements. The stone is a mesh with a second program on the same context. The page reads `CURRENT_PROGRAM` and `VERTEX_ARRAY_BINDING` after `begin()` to go back to ElementGL's program after drawing the stone |
| Do elements in other rooms take presses? | measured: no | Only the room you're in gets hit boxes, and only after you stop turning or walking. Every other piece is moved to `translate(-100000, -100000)` |
| Does a level written by someone else build? | measured: yes | `train.html` was written by Claude as plain HTML. It builds into six rooms with two portals. HTML typed into the editor is cleaned first (scripts, styles, frames, handlers and outside links removed) |

## Things that bit

- A press that focuses a control can't also turn the camera to face it: the turn moves the control from under the finger before the click lands. Focus turns the camera only when there was no press in the last 700 ms.
- That rule broke the hidden copy of the page that runs one check: `performance.now()` there starts near 0, so "no press for 700 ms" was false for the first 700 ms. The last press time now starts at minus infinity.
- A drag on the stone started a text selection on the walls. The pieces have `user-select: none`, apart from inputs.
- On a portrait phone the horizontal field of view is about 60 degrees. Standing in the middle of the room cut off the notes either side of the back door, so you stand 1.75 m back and a tap steps you up to the wall.
- `.world { display: block }` beat the `hidden` attribute, so the canvas stayed on screen in the text view.

## Not verified

- Speed on a phone. The page sends `dom-level-perf` after 2.5 seconds of drawing.
- A screen reader. Headings, links and forms are in document order and focus moves the camera, but no screen reader was run. TalkBack on the test phone would verify it.
- The on-screen keyboard on a phone: whether focusing a drawn input scrolls the page or resizes the canvas.
- Where the validation bubble goes on a phone.

## For the index

- Forms: the validation bubble for an input in a drawable canvas points at the position set by `updateElementGeometry()`, not the layout position (measured, test browser, `/dom-level/`).
- WebGL: a second program can share ElementGL's context; read `CURRENT_PROGRAM` and `VERTEX_ARRAY_BINDING` after `begin()` and restore them before `quad()` (measured, `/dom-level/`).

## Open ideas

- Let the level say where things go (a `data-wall` attribute) instead of only document order.
- Images as paintings on the walls, and `<details>` as chests that open.
- A level generated on the visitor's device by the built-in language model, cleaned by the same builder.
