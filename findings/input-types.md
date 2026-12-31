# Every input type in a canvas (`/input-types/`, `lib/canvas-input.js`)

Measured in headless Chromium 157 (C157) on 2026-12-18, at 412 px wide and at device scale 2.625 with `--force-device-scale-factor`. The page's 15 live checks give the expected result there (13 pass, 2 documented failures). Nothing here has been run on a phone (A159 not verified).

The question: can every value of `<input type>` get the extra UI that form libraries rebuild it for, while the native input stays the thing that is typed in, tapped, submitted, validated and read out?

The page is a catalogue of the 22 types in the order of the HTML standard, plus five patterns libraries build on top of a type (one-time code, switch, segmented control and radio cards, star rating, two-thumb price range). Each entry lists where the type is used, the libraries that replace it, a main live `<canvas-input>` and a few other uses of the same type (70 wrappers on the page), and a "Show the code" listing with the markup of each example and the part of the library that draws it. A section near the top shows how to load the component on another page. The library names come from my own knowledge plus web searches on 2026-12-18 (React Aria's component list, input-otp, mailcheck, zxcvbn, Web Awesome); I didn't open each library's documentation to confirm every component name.

## `<canvas-input>`

A custom element with a shadow root that holds one drawable 2D canvas. Inside the canvas is a small layout (label row, field with parts before and after it, a row of parts under it, note and error line). The page's own input, label and note are light-DOM children slotted into that layout. One `drawElementImage()` call per paint draws the whole layout; the canvas draws the field's box, focus glow and state mark round it, and a "kind" adds its own drawing under or over the layout. Kinds are picked from the input's type, or from `kind="otp | segmented | cards | stars | range-pair"`. 32 kinds in four files: `canvas-input-kinds.js` (text, mask, tags, OTP, search, email, url, tel, password, number), `-choice.js` (checkbox, switch, segmented, cards, stars, range, range pair, colour, file), `-time.js` (date, time, datetime-local, month, week), `-action.js` (submit, reset, button, image).

| Experiment | Result | Why |
|---|---|---|
| Every one of the 22 types has a live example on the page | 22 of 22, counted by the page | |
| A light-DOM input slotted into a drawable canvas in the wrapper's shadow root, empty then with "Hello there" | 0 dark pixels in the field, then 230 | The text is in the picture. Read from a `drawImage()` copy. |
| `FormData` and `form.elements` of a form whose fields are in wrappers | `city=Oban, quiet=on`; `form.elements.length` 2 | The inputs are still the form's own. No hidden input is copied. |
| `elementFromPoint()` at the middle of a drawn text field, and of a one-time code input at opacity 0 | the input in both cases | Every kind that draws a control whole (checkbox, switch, radios, range, file, one-time code) leaves the input at opacity 0 over its drawing, so the tap, drag, drop and focus are the browser's. |
| A click on the submit button of a form with an empty required field | not sent; error line "Please fill out this field."; `aria-invalid`; the field focused; `aria-describedby` names the error line | The wrapper cancels `invalid`, so the browser's bubble doesn't show. |
| An async `validate()` that takes 200 ms | while it runs: `validationMessage` "Checking…", `checkValidity()` false; after: true | The pending check is a custom validity error, so the form can't be sent with an unchecked value. |
| `--ci-surface: rgb(0, 200, 0)` on the wrapper, then `rgb(0, 0, 220)` and `CanvasInput.restyle()` | the field's fill read 0,200,0 then 0,0,220 | Colours, radius and font are custom properties read from the computed style, so the page's stylesheet brands the canvas. The page switches three brands this way. |
| `drawElementImage()` on an `<input type="hidden">` that is a child of a drawable canvas | throws: "Descendants passed to DrawElementImage must have the 'drawable' attribute"; with `drawable`: "No cached paint record for element" | Expected fail. It has no box. |
| A text file given to `<input type="file" accept="image/*">` through `DataTransfer`, as a drop does | the plain input is valid; in a wrapper it is invalid with "notes.txt is not one of: image/*." | Expected fail. The browser only uses `accept` to filter its chooser. The file kind checks `accept` and `data-max-size` itself. |
| Two range inputs with `pointer-events: none` and thumbs with `pointer-events: auto`, at opacity 0 in the canvas | at 20: the low input; at 80: the high input; at 50: the wrapper | Each thumb is its own input, with its own focus and arrow keys, over one drawn track. |
| A one-time code typed as "12a34" then "56" | "1234", then `complete` fired with 123456 | |
| A field changed and blurred, then `form.reset()` | dirty and touched before; neither after, value "start" | The wrapper listens for `reset` on the form. |
| `data-mask="#### #### #### ####"` with "4242x4242" typed; `kind="tags"` with "a, b, c" | "4242 4242", invalid with "Enter all 16 characters."; 2 chips | |
| A click at 30, 20 on an `<input type="image">`, read with `new FormData(form, e.submitter)` | `t.x, t.y` = 30, 20 | |
| A `contextlost` event on the wrapper's canvas | plain HTML, the input 21 px tall and hit at its own point, canvas 0 by 0 | The layout is moved out of the canvas: a canvas that isn't drawn doesn't show its children. |
| `npm run check:jank -- /input-types/` | holds still; 0 GL contexts; 18.7 MB of canvas memory estimated with the checks run; long tasks 1.2 s in total on load | One 2D context per wrapper. A wrapper more than a screen away sets its canvas to 0 by 0. |
| `node tools/draw-size/audit.mjs /input-types/` | 0 calls with no size | |

Also seen while building (C157, not in a live check):

- `type="email" multiple` removes the spaces after the commas from the value the page wrote ("grace@example.com, alan@example, " reads back as "grace@example.com,alan@example,").
- `alan@example` is a valid email address to the browser. The chips take each address's validity from a scratch email input so they follow that rule.
- `checkValidity()` fires `invalid` too, the same event a submit fires. A wrapper only shows errors and takes focus for an `invalid` within a second of a press on a submit button or Enter in a field. A page that calls `reportValidity()` gets the quiet path.
- Cancelling every `invalid` event also stops the browser focusing the first invalid control. The wrapper focuses it.
- An async check of the same value is not run twice: blurring a field after typing would otherwise start a second check and leave it pending when the submit button is pressed.

## Things that bit

- The first version left "Checking…" as the custom error after an async check passed, so a valid form couldn't be sent. The custom error is now cleared whenever there is no message.
- A shared rule that tinted a pressed button covered the colour dots drawn under the swatch buttons. The swatches opt out of it.
- The first plain HTML fallback hid every field: the layout was still inside a canvas with `display: none`.
- The range's value bubble rose into the label row. The range's box is now 64 px tall with the track drawn near its bottom; the input is at opacity 0, so its own track position doesn't matter.

## Not verified

- Chrome 159 on Android: all of it. In particular touch drags of the drawn range and the two-thumb range, the stars and cards by touch, and the size of tap targets.
- The SMS code suggestion filling the one-time code input, password managers filling the drawn password field, and autofill of the name, email and phone fields.
- A real file drop onto the drawn zone (the check gives the files through `DataTransfer`), and the camera with `capture`.
- Where the system date, time, month, week and colour pickers open for a field drawn in a canvas.
- A screen reader: the error line is a light-DOM element named by `aria-describedby`, and the shadow root's buttons are in the accessibility tree, but nothing was read out.
- Caps Lock detection on a phone keyboard.

## For the index

- Forms: a light-DOM `<input>` slotted into a drawable canvas in a custom element's shadow root keeps its form, `FormData`, constraint validation and hit testing. C157, `/input-types/`.
- Forms: cancelling `invalid` stops the browser's bubble and its focus on the first invalid control; `checkValidity()` fires the same event as a submit.
- Forms: `accept` is not checked for files set through `DataTransfer`; validity stays true.
- Forms: two `type="range"` inputs with `pointer-events: none` and thumb `pointer-events: auto` are hit tested by thumb when drawn at opacity 0 in a canvas.
- Drawing: `drawElementImage()` on a hidden input throws "No cached paint record"; without `drawable` it throws that descendants must have the attribute.

## 2026-12-19: pages per type, drawn pickers, autofill

Pages: `/input-types/<type>.html` for 22 types and patterns, and five autofill pages (`autofill-sign-in`, `-sign-up`, `-card`, `-address`, `-code`). They are written by `node tools/input-types/build.mjs` from `tools/input-types/src/` and `types.mjs`. `node tools/input-types/measure.mjs` records each page's live checks and `node tools/input-types/autofill.mjs` records the browser's own autofill, both into `tools/input-types/measured.json`, and the pages' Findings are written from that file. Research notes: `docs/form-controls-research.md`.

| Result | Browser, date | How |
|---|---|---|
| Live checks pass on all 27 new pages (6 each, 2 on hidden, 7 on the card page) | Headless Chromium 157, 2026-12-19 | `measure.mjs` |
| 28 of 28 pages hold still | Headless Chromium 157, 2026-12-19 | `npm run check:jank` |
| A date, time, datetime-local, month, week or colour input with `pointer-events: none` and its click cancelled never opened a picker; a touch on the field opened the drawn panel; a touch on a day button set `value` to 2026-12-22 and fired input | Headless Chromium 157 as a Pixel 7, 2026-12-19 | scripted touch |
| Card autofill fills the four inputs drawn on the card (`<card-face>`), each `:autofill` and valid; the number is regrouped and 08/2029 becomes 08/29 while the mark stays | Chromium 158 (full build), 2026-12-19 | `autofill.mjs` (CDP `Autofill.trigger`) |
| Address autofill fills 9 of 9 delivery fields, a `<select>` with `shipping country` included, and 4 of 4 of the one-box billing form (a textarea got both street lines) | Chromium 158, 2026-12-19 | `autofill.mjs` |
| Sign-up: `name`, `username` (the email) and `tel` filled from an address profile; `given-name`, `family-name`, `organization` filled; `nickname`, `organization-title`, `bday`, `url` were left empty | Chromium 158, 2026-12-19 | `autofill.mjs` |
| `autocomplete="email"` in a form whose other fields say `shipping` was left empty; `shipping email` was filled | Chromium 158, 2026-12-19 | `autofill.mjs`, before and after the change |
| A UK number was filled as 7700900123 (no leading 0) | Chromium 158, 2026-12-19 | `autofill.mjs` |
| The browser's autofill background is gone with `transition: background-color 600000s` on `:autofill` (computed alpha 0) | Chromium 158, 2026-12-19 | computed style after a fill |

Things that bit:

- A click dispatched on a slotted input also passes through the shadow tree's field box, so the panel opened and shut in one event. The field's handler ignores a click whose first target is the input.
- The headless shell has no `Autofill` protocol domain. The full Chromium build has, and it is version 158 here while the shell is 157.
- `Autofill.trigger` refuses a card and an address in one call.
- The test stage is 340 px tall, so six fixtures mounted together were clipped and set to 0 by 0. The checks mount one at a time.

Not verified (all need the phone, Chrome 159 on Android):

- That no system dialog opens for date, time, month, week and colour, including when a failed submit calls `focus()` on one.
- A saved password, a generated password and a passkey on the sign-in and sign-up pages. The DevTools protocol can't fill those.
- The code from a text message on `/input-types/autofill-code.html` (the message to send is on the page).
- A real saved card and address from Chrome's own list, and Google Pay's card prompt.
- The touch keyboard for each `inputmode`, touch drags of the colour sliders, and frame rate of the card turning.
- The `:autofill` line in `npm run reports`: each form reports once, with token names and no values, the first time a field is filled.

For the index: `/input-types/` is now an overview with one example per type; pickers are in `public/lib/canvas-input-pickers.js`; the drawn card is `public/lib/card-face.js`.

## 2026-12-19, later: picker variations

`data-pick` on a colour, date or time input chooses the picker: colour `sliders`, `rgb`, `wheel`, `square`, `palette`, `shades`, `contrast`; date `strip`, `birth`; time `slots`. All are in `public/lib/canvas-input-pickers.js`.

| Result | Browser, date | How |
|---|---|---|
| A touch on the wheel set the colour input from #e0a458 to #9c50e7, on the square from #3f8fd2 to #1789e6, on a palette cell to that cell's colour | Headless Chromium 157 as a Pixel 7, 2026-12-19 | scripted touch |
| The contrast palette disabled 25 of 40 colours against the site's surface colour at 4.5:1 | same | counted from the page |
| Four touches (decade, year, month, day) set an empty date input to 1933-05-09 | same | scripted touch |
| A touch on a slot set the time input to 18:00; three taken slots were disabled | same | scripted touch |

Not verified: finger drags on the wheel and the square on the phone (they use pointer capture and `touch-action: none`), and "Pick from the screen" (the EyeDropper API, which Android doesn't have).

## 2026-12-19, evening: controls borrowed from other platforms

Thirteen controls that phone apps and design systems have and HTML doesn't, each on the native input that holds its value. `data-pick="wheels"` (time, date, month, week, datetime-local) and `data-pick="clock"` (time) are in `public/lib/canvas-input-pickers-wheel.js`. `kind="dial"`, `ruler`, `pin`, `dialpad`, `slide`, `chips`, `mood`, `daynight`, `palette`, `compose` and `avatar` are in `public/lib/canvas-input-kinds-pro.js`. The table of where each comes from, with sources, is in `docs/form-controls-research.md`.

| Result | Browser, date | How |
|---|---|---|
| A slow drag of the hour wheel moved a time input from 06:45 to 09:45, and a tap on the pm row made 09:55 into 21:55 | Headless Chromium 157 as a Pixel 7, 2026-12-19 | touch events sent over the DevTools protocol |
| A tap at nine on the clock dial set 14:30 to 21:30 and moved on to minutes; a tap at three then set 21:15 | same | same |
| On the date wheels a tap on February made 2031-03-14 into 2031-02-14, and End on the day wheel stopped at 28 | same | touch, then a key |
| A drag round the dial into the gap at the bottom stopped at the maximum (30) and did not jump to the minimum | same | touch |
| A 90 px drag of the ruler added 16 steps with the speed it was let go at; a flick carried on for 54 more | same | touch |
| Five taps on a four-digit PIN keypad left "1234"; a hardware "9" was accepted and "a" was not; `inputmode` was `none` | same | touch and keys |
| Holding 0 on the dialler for 0.8 s typed "+" | same | touch |
| The slide handle let go half way left the checkbox unchecked, a tap at the far end did nothing, a full drag checked it, and Space checked it from the keyboard | same | touch and keys |
| "nwb" in the command palette left one row, "New booking"; Arrow Down and Enter wrote the second row of "ch"; a tap on a row kept the focus in the input | same | keys and touch |
| 50 characters over the limit made the textarea invalid with "50 characters too many. The limit is 140." and it grew from 119 to 169 px | same | keys |
| A 600 by 400 picture framed as "100,0,400", after a 60 px drag "200,0,400", at 2x zoom "300,100,200", with the file still in the file input | same | a file set by the test, touch |
| With `setPlain(true)` the wheels, the dial, the ruler and the keypad's pictures are gone and the browser's own input takes the pointer again | same | read from the page |
| A live check on each of the 15 pages uses its borrowed controls once by script and reads the input before and after: 7 of 7 checks pass on each | same | `node tools/input-types/measure.mjs` |
| The 15 changed pages and the overview hold still | same | `npm run check:jank` |

Things that bit:

- The `hidden` attribute lost to an inline `display: flex` on the palette's rows, so rows that no longer matched stayed on screen. The rows set `display` themselves now.
- A script press on the dial moved the focus to the input, which the stability check counts. A press focuses the input only when the event is trusted.
- Blue to orange through the middle of RGB is grey, so the thermostat's arc goes through violet and pink.

Not verified (all need the phone):

- How the wheels feel under a finger: the speed they keep, where they settle, and that the page doesn't scroll while one is dragged (`touch-action: none` on each column).
- That `inputmode="none"` keeps the keyboard shut on the PIN field, and what a password manager offers on it.
- The slide handle against a horizontal swipe gesture of the browser, at the left edge of the screen.
- The photo framer with the phone's real file chooser and camera.
- A screen reader on the spinbutton wheels, the combobox and the faces.

For the index: `data-pick="wheels"` and `"clock"`, and eleven new kinds, as above. An element with class `drawn-only` in the component's shadow tree is hidden in the plain fallback.

## 2026-12-19, later still: a page for each borrowed control

Paul asked for each control to have its own page so each is listed on `/all/`. There are 13: `/input-types/control-wheels.html`, `-clock`, `-dial`, `-ruler`, `-pin`, `-dialpad`, `-slide`, `-chips`, `-mood`, `-daynight`, `-palette`, `-compose`, `-avatar`. Each has the example from the type page plus one to three more uses, where the control comes from, what stays native, how it works, its code, live checks and what needs a phone. They are generated from `CONTROLS` in `tools/input-types/types.mjs`.

| Result | Browser, date | How |
|---|---|---|
| 7 of 7 live checks pass on each of the 13 control pages | Headless Chromium 157 as a Pixel 7, 2026-12-19 | `node tools/input-types/measure.mjs` |
| The 13 pages hold still | same | `npm run check:jank` |
| All 13 are in the generated page list that `/all/` reads | 2026-12-19 | `npm run pages` |

Not verified: the same items as the section above, and for one frame after a closed picker opens the canvas showed its old picture stretched to the new height in a screenshot taken 0.7 s after the tap. It was right 2.5 s after. I haven't timed how long it lasts.

## 2026-12-24: weekly run

Three more controls, each with its own page: `/input-types/control-duration.html`, `control-signature.html`, `control-seats.html`. Code in `public/lib/canvas-input-kinds-more.js`.

| Result | Browser, date | How |
|---|---|---|
| A tap on the next row of the hours wheel took a duration from 90 to 150 minutes, and typing 200 rolled the wheels to 3 h 20 min | Headless Chromium 158 as a Pixel 7, 2026-12-24 | touch events over the DevTools protocol, keys |
| A required signature pad was invalid before a stroke. After one stroke the file input held `signature.png`, `image/png`, 15,600 bytes, 600 by 260, and was valid | same | touch |
| A tap on a taken seat left the choice at 3C, a tap on 5A chose it, and two Arrow Left presses went to 4C | same | touch, keys |
| 7 of 7 live checks pass on the three new pages and on the number, file and radio pages | same | `node tools/input-types/measure.mjs` |
| `alpha` and `colorSpace` are not properties of a colour input; `#ff000080` and `rgb(255 0 0 / 50%)` read back as `#ff0000`; `rebeccapurple` reads back as `#663399` | Chromium 158, 2026-12-24 | a script in the test browser |

Things that bit:

- `margin-right` on a grid item in a fixed-width track doesn't widen the track, so the aisle didn't show. The seats each side are moved with `left`.

Not verified (need the phone): signing with a finger and with a stylus, the duration wheels under a finger, seats of 42 px under a thumb.

## 2026-12-31: weekly run

Two more controls, each with its own page: `/input-types/control-some.html` and `/input-types/control-files.html`. Code in `public/lib/canvas-input-kinds-rules.js`.

| Result | Browser, date | How |
|---|---|---|
| A group with `data-min="2" data-max="3"` and one box ticked gave the first checkbox the message "Choose at least 2. One is chosen." A tap on a second box cleared it. A tap on a fourth box left three ticked | Headless Chromium 158.0.8127.88 as a Pixel 7, 2026-12-31 | touch taps |
| A file input given two files and then one more held all three, in the order chosen. A tap on the second Remove button left the first and third, and focus went to the next Remove button | same | `setInputFiles()`, a touch tap |
| With `data-max-files="3"`, four files given left three in the input, and the input stayed valid | same | `setInputFiles()` |
| 7 of 7 live checks pass on the two new pages and on the checkbox and file pages | same | `node tools/input-types/measure.mjs` |
| `FormControlRange` is not on `window`. `appearance: base-select` is supported and `appearance: base` is not. The colour input has no `alpha` property | Chromium 158.0.8127.88, 2026-12-31 | a script in the test browser |

Things that bit:

- `preventDefault()` in a checkbox's `click` event takes the tick back and sends no `input` or `change`. That is how a tick past the maximum is refused, so no listener sees a tick that didn't happen.
- A notice ("One was left out") set as a validity message makes the input invalid and stops the form. It's shown beside the label.

Not verified (need the phone): the Android file chooser adding to the list, Remove buttons of 30 px under a thumb, what a screen reader says when a tick is refused (nothing is announced now).
