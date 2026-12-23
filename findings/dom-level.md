# The DOM as the level (`/dom-level/`)

Added 2026-12-23. An HTML page of sections, headings, paragraphs, links and forms is built into a 3D level: sections are rooms, links are doors, headings are signs, forms are barred doors that open when the form is valid. The page's own elements hang on the walls in one WebGL 2 context and still work. "See it as a plain page" moves the same nodes out of the canvas and shows one room at a time, dressed by CSS. Typed commands and a map work in both. Idea 44 in the ambitious experiences list.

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
| Does a link drawn back to front in a canvas inside the canvas take a press? | measured: yes | The mirror is a 2D drawable canvas that is a child of the WebGL canvas. It draws its children under `scale(-1, 1)`, and the outer canvas uploads it as one texture on a quad in perspective. A real click at the drawn link went through both and walked into the mirror world |
| Does a level drawn with left and right swapped keep its hit boxes? | measured: yes | The mirror world negates the first entry of the projection matrix. The hit matrices come from the same matrix, so the flipped sign and door label take presses where they're drawn |
| Do puzzles written in JavaScript run the same in both views? | measured: yes | Each puzzle listens to its own inputs, so moving the nodes between the canvas and the text view changes nothing. The code wheel read EMBER at 3 in both; the lamp puzzle was solved by clicking drawn checkboxes |
| Can a custom validity message bar a door? | measured: yes | An unsolved lamp puzzle keeps `setCustomValidity()` on its first box, so `checkValidity()` is false until every lamp is lit |
| Do a picture and a video draw on a wall? | measured: yes | SVG files in `<img>` and a VP9 `<video>` (made with ffmpeg by `tools/dom-level/water.mjs`) in figures. The video raises a paint event per frame; only the one in your room plays |
| What does `offsetTop` say for a child of a canvas inside a canvas? | measured: 0 | Every child of the mirror canvas read `offsetLeft` and `offsetTop` 0 whatever its margins. The mirror stacks its children from their heights and margins instead |
| Does a tap in a doorway work without hit testing? | measured: yes | A ray from the camera through the tap, intersected with each doorway rectangle of the room |
| Does a level written by someone else build? | measured: yes | `train.html` was written by Claude as plain HTML. It builds into six rooms with two portals. HTML typed into the editor is cleaned first (scripts, styles, frames, handlers and outside links removed) |
| Can the camera go up to an element when it's tapped, without losing the tap? | measured: yes | On `click` the press has landed, so moving the hit box is safe. A tapped note grew from 103 to 331 CSS px wide and a second tap put it back |
| Does an `inert` element still draw in the canvas? | measured: yes | The rooms behind bars are inert and are still seen through the bars. Their controls take no focus |
| Can the same elements be a designed page with no canvas? | measured: yes | The plain page is CSS on the same nodes: arched doors placed by a `data-wall` attribute from the plan, bars that lift, a mirror turned by `scaleX(-1)`. With the API's methods deleted from the browser, level 1 can be played to its end |
| Can typed text play both views? | measured: yes | `commands.js` presses links, fills forms and clicks checkboxes. The same list of commands finished level 1 in the 3D view, the plain page and the browser with no API |

## Things that bit

- On Paul's phone (Android Chrome 161, 2026-12-23) links in the first version didn't walk through. Likely reason, by emulated touch on that commit: only the 107 by 21 px sign in the doorway was a link, and a tap 22 px or more below it, in the dark of the doorway, only stepped closer. A tap anywhere in a doorway now goes through it (a ray from the camera). He then said it "seems to work well", at 55 to 60 paints a second, and no `dom-level-tap` report came in.
- Tabbing went through locked doors: focus takes you to the focused element's room, so Tab from the hall walked into the vault. Rooms behind a barred door are now `inert`.
- `<input type="number" min="7" max="7">` told a wrong guess the answer ("Value must be 7"). A `pattern` doesn't.
- Switching to the plain page halfway through a door left the walk unfinished and every link dead. Hit boxes stayed where they were when the canvas changed width, until a `ResizeObserver` placed them again.
- The shader used a `fract()` hash that draws lines on Paul's phone (`findings/aurora-type.md`). It uses the whole-number one now.
- `display: block` on the text view's children beat the `hidden` attribute, so the text view showed every room at once, and the lamp puzzle's hidden output showed before it was solved.
- `(cond && take()) ?? take()` gives `false`, not a slot, when the condition is false. Notes lost their slots until it was `(cond ? take() : null) ?? take()`.
- A level-wide theme was read from the first element with a `theme-` class, which was the mirror world's section, so every room became glass.

- A press that focuses a control can't also turn the camera to face it: the turn moves the control from under the finger before the click lands. Focus turns the camera only when there was no press in the last 700 ms.
- That rule broke the hidden copy of the page that runs one check: `performance.now()` there starts near 0, so "no press for 700 ms" was false for the first 700 ms. The last press time now starts at minus infinity.
- A drag on the stone started a text selection on the walls. The pieces have `user-select: none`, apart from inputs.
- On a portrait phone the horizontal field of view is about 60 degrees. Standing in the middle of the room cut off the notes either side of the back door, so you stand 1.75 m back and a tap steps you up to the wall.
- `.world { display: block }` beat the `hidden` attribute, so the canvas stayed on screen in the text view.

## Not verified

- This version on a phone: going up to a note by tapping it, the plain page's slide between rooms, and its speed now that the stone is redrawn with a costlier hash.
- The plain page in Safari and Firefox. It was played to the end in Chromium with the API's methods deleted, which is not the same as another engine.
- Long-press selection of the notes on a phone, and the hidden ink showing when selected.

- Speed on a phone. The page sends `dom-level-perf` after 2.5 seconds of drawing.
- A screen reader. Headings, links and forms are in document order and focus moves the camera, but no screen reader was run. TalkBack on the test phone would verify it.
- The on-screen keyboard on a phone: whether focusing a drawn input scrolls the page or resizes the canvas.
- Where the validation bubble goes on a phone.

## For the index

- Nested canvases: a link drawn under `scale(-1, 1)` in a canvas that is itself drawn in perspective in a WebGL canvas takes a press where it's drawn (measured, `/dom-level/`).
- Layout: `offsetTop` and `offsetLeft` read 0 for children of a canvas inside a canvas (measured, `/dom-level/`).

- Forms: the validation bubble for an input in a drawable canvas points at the position set by `updateElementGeometry()`, not the layout position (measured, test browser, `/dom-level/`).
- WebGL: a second program can share ElementGL's context; read `CURRENT_PROGRAM` and `VERTEX_ARRAY_BINDING` after `begin()` and restore them before `quad()` (measured, `/dom-level/`).

## Open ideas

- Let the level say where things go (a `data-wall` attribute) instead of only document order.
- `<details>` as chests that open.
- More puzzle kinds: sliding tiles, a balance with weights, a circuit of switches.
- A level generated on the visitor's device by the built-in language model, cleaned by the same builder.
