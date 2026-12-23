# Escape room made of form controls (`/escape-room/`)

Measured on 2026-12-23 in headless Chromium 159 (`HeadlessChrome/159.0.8154.112`, the Playwright build installed in the cloud container) at 412 by 860 CSS pixels with touch, and 1200 px wide for the social picture. Scripts: the page's live checks (`?autochecks=1`), `node tools/escape-room/play.mjs` (plays the whole room with CDP touch input, 12 of 12 steps pass), `npm run check:jank -- /escape-room/`, `npm run check:writing -- /escape-room/`. Chrome 159 on Android (A159), TalkBack and a real GPU are **not verified**.

The page: one `<form>` wraps one `<canvas content="drawable" layoutsubtree>`. Nine `drawable` children (a notice, the desk drawer, a clock, the safe's fieldset, the safe's dial ring, the inside of the safe, the keypad, a note, the door plate) are drawn as textured quads in a lit room by one `ElementGL` WebGL 2 context, and each gets a projective `updateElementGeometry()` matrix. The rules (`puzzle.js`) use only form features: a required checkbox, `setCustomValidity()` on a range input and a text input, and a form-associated custom element (`sign-note.js`) with `ElementInternals`.

## Forms through a canvas

| Question | Result | Notes |
|---|---|---|
| Do controls that are children of a drawable canvas belong to a `<form>` that wraps the canvas? | measured (C159) | Yes. `input.form` is the form, a form-associated custom element's `ElementInternals.form` is the form, `form.elements` lists both, `checkValidity()` is false while they are empty. No `form=""` attribute needed. |
| Can a whole game be solved with form operations only, and is the browser's first invalid control the next puzzle? | measured (C159) | Live check on a copy of the stations with no canvas: first invalid control was `torch → dial → code → signature → none`, then `requestSubmit()` submitted with `torch=on, dial=40, code=4719, signature=…`. The document order of the stations is the puzzle order, so interactive validation is the hint system. |
| Does Chromium open a closed `<details>` to reach an invalid control inside it? | measured (C159): no | A bare form with a required checkbox in a closed `<details>`: `requestSubmit()` logs "An invalid form control with name='' is not focusable.", leaves the details closed, focuses nothing and does not submit. The live check records this as an expected failure. |
| Does opening the `<details>` inside the `invalid` event let the browser focus the control? | measured (C159): yes | With a capturing `invalid` listener that sets `drawer.open = true`, the browser then focused the checkbox (`document.activeElement` was `#torch`). |
| Does the browser's own focus on an invalid control in the room scroll the page? | measured (C159): yes | With the room 457 px down the page, pressing the door scrolled the page to 0: the browser scrolled to the checkbox's box, which was wherever the last camera position had put it. The room now cancels every `invalid` event (no focus, no bubble), says the message in a `role="status"` line, walks the camera and calls `focus({ preventScroll: true })`. The play script then ends at the same scroll position it started at (457 px for all 12 steps). |
| In which order does `invalid` fire? | measured (C159) | On every invalid control in document order (`torch, dial, code, signature`), before the browser focuses the first. Microtasks run between the events, so a "first one only" flag reset with `queueMicrotask()` let the last control win. Resetting it with `setTimeout()` works. |
| `contenteditable` and forms | measured (C159) | `contenteditable` is not a form control. `<sign-note>` (form-associated, `delegatesFocus`, `contenteditable="plaintext-only"` in its shadow root) reports `valueMissing` with `setValidity(…, anchor)`, and `FormData` gets its text from `setFormValue()`. A CDP touch tap on its drawn line focused it and `keyboard.type('Paul')` set its value to `Paul`. |
| Do the room's elements keep their state when moved out of the canvas and back? | measured (C159) | With `moveBefore()`: the note's text, an open `<details>` and the form owner were kept. The "Plain form" button uses this. |

## Input through the 3D picture

| Question | Result | Notes |
|---|---|---|
| Does a tap on the picture of a key reach that key? | measured (C159) | Live check and play script: the centre of key 5, projected through the page's hit matrix, `elementFromPoint()` → key 5. Real touch taps on 4, 7, 1, 9 hit those keys and typed `4719`. |
| Can a range input drawn on a turned, projected plane be dragged by touch? | measured (C159) | A CDP touch drag along the projected track of `#dial` from 3% to 68% of its width set the value to exactly 40. The range maps the finger along the transformed track, not the layout box. |
| Does `pointer-events: none` on a station's controls send taps from across the room to the station's wrapper? | measured (C159) | Yes. From the overview the same point over key 5 returns `#st-keypad`, the wrapper, whose click handler walks the camera. Toggling `data-near` (an attribute) also clears the remembered hit-test answer. |
| Does `pointer-events: none` stop a screen reader or keyboard from using the control? | inferred | No: `pointer-events` does not change focus or the accessibility tree, and the click gate only cancels a click whose target is the wrapper itself, so a click sent to the control (keyboard, AT) goes through. TalkBack not verified. |
| Drag to look round on a page that scrolls | reported (A159), then changed | First version had `touch-action: pan-y`: sideways turned the view, but Paul found that dragging up and down on his phone scrolled the page. Now `touch-action: none`: a drag in any direction turns (yaw) and tilts (pitch, clamped to −0.95 to 0.7 rad), and the page scrolls from outside the room (the stage is 78svh tall). A swipe ends in a click on whatever is under the finger, which has to be swallowed, and the flag that swallows it has to expire, or it eats the next real tap. |

## Accessibility and focus

| Question | Result | Notes |
|---|---|---|
| Are the controls in the canvas in the accessibility tree? | measured (C159, CDP `Accessibility.getFullAXTree`) | Yes, with names: disclosure "Desk drawer", slider "Dial", textbox "Code", group "Keys" and buttons 1 to 9, "Clear", "Delete last digit", textbox "Sign out before you leave", button "Open the door", image "A wall clock that has stopped at twenty to eight", regions "Notice on the west wall" and "Inside the safe". |
| Does Tab walk the room? | measured (C159) | Tab order is the document order: drawer summary (camera to desk), dial (camera to safe), code and the twelve keys (keypad), note (note), door (door). The torch is skipped while the drawer is closed. |
| Is the UV ink readable without the 3D view? | measured (C159) | The ink is a span that CSS shows only when `#room-form:has(#torch:checked)`. In 3D the shader also hides ink-coloured pixels outside the torch cone. |

## Drawing

| Question | Result | Notes |
|---|---|---|
| Which elements does the `paint` event name? | measured (C159) | Only the station that changed: a key press gave `changedElements = [st-keypad]`, moving the dial gave `[st-safe]` (the ring turns by geometry, so it isn't repainted). No paint events while idle. One `texElementSubImage2D()` plus `generateMipmap()` per named element. |
| Graphics budget | measured (C159, check:jank) | 1 WebGL context, 13 MB and 1.62 MP of canvas at 412 px, 0 readbacks, 0 snapshots, cls 0, no focus moves, no scroll. Long tasks 8.5 s in 6 s, from software rendering in the test browser while the objects pulse for their first 8 seconds. The loop stops when nothing moves. |
| `drawElementImage()` size rule | not applicable | The page draws only through `texElementSubImage2D()`, so `tools/draw-size/audit.mjs` has nothing to measure. |

## Things that bit

- `box()` named the face that points to −z "front". For the door frame on the north wall the room-facing side is +z, so the visible face was the one inside the wall and z-fought with it into a ladder pattern. The safe had the same mistake and showed a solid front over its open interior.
- A tap on the torch scrolled the page up 22 px. The message box at the bottom of the stage is positioned from the bottom, so a longer message grows upwards, and it was the scroll anchor. `overflow-anchor: none` on the stage stopped it. The guard already sets it on the drawable canvas, not on the elements beside it.
- The canvas starts 660 px down the page under a long first paragraph at 412 px wide, so the door was off screen and `elementFromPoint()` returned `null`. The paragraph is now two lines.
- In the hidden bench copy, a check that ran after another check's result had handed focus back to the parent page could not get focus: interactive validation left `document.activeElement` on `<body>`. Running the focus check first fixed it.
- `HTMLElement.click()` on a control in a station you aren't standing at was cancelled by the first version of the click gate. That would have stopped a screen reader's activation too. The gate now acts only when the click's target is the wrapper.

## Found in the review of 2026-12-23

- The plaster and wood noise used `fract(sin())`, which phone GPUs round differently. It uses the whole-number hash from /aurora-type/ now. Not yet looked at on the phone.
- A tap within 0.4 s of a drag was ignored: the page was waiting to swallow the click a mouse sends after a drag, and touch doesn't send one. A new press clears that now.

## Not verified

- Chrome 159 on Android: dragging to look up and down with `touch-action: none`, and whether scrolling past a 78svh room from outside it is comfortable, the range dragged by a finger at an angle, `inputmode="none"` keeping the keyboard shut on the code field, the soft keyboard over the note, frame rate on a real GPU.
- Where Chromium would show its native validation bubble for a control whose hit box is a projected quad. Headless shows no bubble, and the room now cancels the bubble along with the scroll. A copy of the page without `cancelInvalid` on the phone would answer it.
- TalkBack: playing the whole room by swipe navigation and double tap, and whether the camera following focus is useful or noise.
- A lost WebGL context on the phone (the page puts a message in the status line and the form keeps working).

## Open ideas

- A second room where the puzzles use other form features: `<select>` as a combination lock, `<input type=color>` as a light mixer, `formaction` on two doors, `:user-invalid` drawn as the room's lights.
- Read the validation bubble's position on the phone and draw the message on the object instead.
- A shared room across two tabs, one person per tab, the form state sent with `BroadcastChannel`.

## For the index

- Forms: controls inside a drawable canvas belong to a form that wraps the canvas, and interactive validation, `setCustomValidity()` and form-associated custom elements work through it (measured C159, `/escape-room/`).
- Forms: interactive validation scrolls the page to the invalid control's box, which for a control on a projected plane can be anywhere; cancel `invalid` and focus with `preventScroll` (measured C159, `/escape-room/`).
- Forms: Chromium does not open a closed `<details>` to focus an invalid control inside it ("An invalid form control … is not focusable", no submit); opening it in the `invalid` listener lets the browser focus the control (measured C159, `/escape-room/`).
- Hit testing: a range input on a projected `updateElementGeometry()` plane is dragged along the transformed track by touch (measured C159, `/escape-room/`).
- Paint event: `changedElements` names only the drawable child whose content changed (measured C159, `/escape-room/`).
