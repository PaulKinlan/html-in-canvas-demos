# Date and time pickers (`/date-pickers/`, `lib/date-pickers/`)

Results are measured in C157 (headless Chromium 157 driven by Playwright, mouse and emulated touch at 412 px) on 2026-12-18, unless marked otherwise. Nothing here has been run on A159. The ecosystem notes behind the page are in [docs/date-pickers.md](../docs/date-pickers.md).

## What the page is

Nine cards, each a custom element (`<stay-picker>`, `<fare-picker>`, `<table-picker>`, `<meeting-picker>`, `<alarm-picker>`, `<report-picker>`, from `lib/date-pickers/elements.js`) round inputs written in the page's HTML. The element adds one `<canvas content="drawable" layoutsubtree>` in the light DOM and moves the page's inputs into it (`Card.adopt()` in `core.js`): they keep their names, values and attributes, stay in the page's form, and the page's `<label>` text becomes the field's caption. Measured 2026-12-19 in C157: the adopted input is the same node, is in `form.elements` and FormData, and is hit where drawn. The native input is the card's field (calendar icon hidden, drawn by the canvas), the days and times are `<button>` elements, and the canvas paints the card and its picture under them. `lib/date-pickers/core.js` holds the shared month grid and range selection (`Card`, `RangeCard`).

| Card | Inputs | What the canvas adds |
|---|---|---|
| Hotel stay (`stay.js`) | two `date` | sunset header, band across the stay, discs that pop, a tooltip (`<output>`) drawn above a day, sold-out nights that pulse, month slide. Three brands from custom properties |
| Flight fares (`fares.js`) | two `date`, `month`, trip radios | route arc with a plane that moves as the form fills, a bar graph of 56 days that can be tapped, fares that change to round-trip totals |
| Restaurant table (`table.js`) | `date`, `time` (step 1800), `select` | awning, 28 day buttons on a curved strip that drags, slots that flip in |
| Call across time zones (`meeting.js`) | `datetime-local` (step 1800), two `select` | week grid, the guest's clock and shaded night (Temporal), a block that eases to its slot and hatches red on a conflict |
| Alarm (`alarm.js`) | `time` (step 300), checkboxes | two drums of buttons on a cylinder, the sky at the time shown |
| Report range (`report.js`) | two `date` (max today), preset radios, checkbox | revenue bar in each day, line chart of the period over the one before, a total that counts |

The first version of this page (same day) had the native inputs outside the canvases, beside plain grids of buttons. Paul's reaction was that seeing the original date picker next to the drawn one made no sense and that it didn't look like a real product, so the inputs moved into the cards as their fields.

Added 2026-12-19, all measured in C157 the same day:

- `<week-picker>` (`week.js`): a veg box's first delivery week on `<input type="week">`. Rows are buttons for ISO weeks. `step="2"` with `min` makes every other week a `stepMismatch` natively, across the end of 2026, which has 53 weeks (1 January 2027 is in 2026-W53). `valueAsNumber` is the week's Monday. The closed week is a custom error.
- `<statement-picker>` (`statement.js`): a statement month on `<input type="month">`. Twelve buttons for a year, filled to the level of the month's spending, and a ring by category. Months outside `min` and `max` are disabled, and a typed month before `min` is a `rangeUnderflow`.
- `<birth-picker>` (`birth.js`): a date of birth on `<input type="date" autocomplete="bday">`. It starts empty and can be typed. By tap it's four screens of buttons in the same box (decade, year, month, day), so any date is four taps with no scrolling. The four taps fire one `input` and one `change`. Under the `min-age` is a custom error, and a date after today is the input's own `rangeOverflow`.

Where the types are used, from the research for these three (sources in docs/date-pickers.md): weeks for meal kits and veg boxes, timesheets, sprints, delivery promises and timetables. Months for statements, payslips, budgets, work and address history and card expiry. For a date of birth, GOV.UK and the US Web Design System ask for three typed boxes and advise against a calendar and against long year lists.

## Results

| Question | Result | How |
|---|---|---|
| Can a native date input be the field of a drawn card? | Yes. It is hit tested where it is drawn, takes typing there, and keeps `min`, `max`, `required` and custom validity | Live check |
| Are buttons laid out by CSS drawn and hit where the canvas draws them? | Yes, three days checked with `elementFromPoint()` | Live check |
| Do taps write the inputs the way typing does? | Yes: `input` and `change` on each field | Live check, and `touchscreen.tap()` on the page |
| Do custom properties and page rules reach the drawing? | `--band: rgb(0, 255, 0)` gave a green band, and a `<style>` rule turned a day's corner red with no call to the canvas | Live check |
| Can the hotel's rules use the browser's validation? | Yes. Sunday arrival, minimum stay, sold-out night (`setCustomValidity()`), check-out before check-in (`rangeUnderflow` from a moved `min`). A tap on a sold-out first night is refused | Live check |
| Submit, reset, disabled | `requestSubmit()` with a broken rule fires `invalid` and no `submit`. `form.reset()` restores the dates and the card follows after one task. In a disabled fieldset every day button is `:disabled` and FormData is empty | Live check |
| One-way trip | Disabling the return input removes it from validation and FormData. The `month` input pages the calendar and follows the arrows | Live check |
| Can 28 buttons share one CSS box and be hit where each is drawn? | Yes. All `.tb-chip` have the same `offsetLeft` and `offsetTop`; the three under the centre and 62 px either side are the right days | Live check |
| `time` with `step` | 16:00 is a custom error (kitchen closed), 19:10 a `stepMismatch`, a Monday disables all 14 slots | Live check |
| `datetime-local` and Temporal | A slot writes `2027-01-05T11:30`. Lengthening the call into a meeting is a custom error. 10:00 London is 05:00 New York in July and 19:00 Tokyo in January | Live check |
| Drums | The button drawn one row below the middle (squashed by the cosine of its angle) is 08 and a tap on it sets 08:00. Typing 21:35 turns both drums. 07:03 is a `stepMismatch` | Live check; mouse drag and touch tap on the page |
| Presets | The 7 days radio fills both inputs, a hand-picked range unchecks every preset, days after `max` are disabled | Live check |
| A touch on the native field | `readOnly` is set on `pointerdown` for a non-mouse pointer and cleared on blur. In emulation the field took focus and no dialog opened, but the system dialog never opens in headless | Playwright touch, not verified on a device |
| `position: absolute` on a child of a drawable canvas | Computes to `static` (expected fail) | Live check |
| Width of a block child of a drawable canvas | Shrinks to its content, 32 px in a 200 px canvas (expected fail) | Live check |

## Things that bit

- `offsetParent` of the canvas's children is the canvas only if the canvas is a containing block. On the page a `filter` made it one. In the check bench, with `filter: none`, boxes came out 400 px too low and nothing was hit. `.dp-canvas` has `position: relative` now.
- A page rule `.demo output` restyled the `<output>` elements inside the cards. They are ordinary elements, so ordinary selectors reach them, wanted or not.
- A card taller than the check panel isn't hit tested below about 400 px, so the checks move a card up with a negative margin to test its lower parts.
- The month slide copies the old month with `drawImage()` into a plain canvas before rebuilding the buttons, and frees it when the slide ends.

## The touch guard (2026-12-19)

Paul on the project chat: he never wants the native date picker to appear when the canvas picker can do the job, and the native one is only the fallback. `guard()` in `core.js` and one rule in `pickers.css`:

- `@media (pointer: coarse)`: `pointer-events: none` on the date, time, datetime-local, month and week inputs inside a card (not inside the plain fallback). A tap lands on the label.
- The label's `click` is cancelled after a non-mouse `pointerdown`, so it is not forwarded to the input.
- If a touch does reach the input (a hybrid device whose first pointer is fine), the input is read-only for that tap and its click is cancelled. Read-only bars an input from validation, so it's given back on blur or after 700 ms.
- Because a touch can't open the field, every date a card needs has a drawn control: the zones card has day buttons and the repeat card's dots set the first and last class.
- A press on a painted region (fare graph, zone strips, repeat dots) has the empty layout box as its target, not the canvas. Handlers test "not a control" with `Card.bare(e)`. Before this the fare graph ignored real taps.

## What went wrong on the phone, and the fallbacks (2026-12-19)

Paul opened the preview at 11:28 and saw plain native inputs with no styling, and the system picker on a tap. No report reached `/api/reports` for either page. What I measured afterwards, in C157:

- The preview Worker answered HTTP 500 for `/date-patterns/`, `/shared/pages.js`, `/lib/date-pickers/elements.js`, `words.js` and `zones.js` in two page loads at about 11:29, one to two minutes after the deploy at 11:27. Thirty-six later requests for the same files all returned 200. I didn't capture the body of a 500, so the cause on the server is not known.
- When `elements.js` or any module it imports fails, no element is defined. The page then showed the fields as written in the HTML: unstyled native inputs, with the system dialog. This matches what he described. It is the likely cause, not a proven one: I can't see what his phone was sent.
- With no API (`--disable-blink-features=CanvasDrawElement`) the cards threw: `toPlain()` moves the children out of the canvas and the cards query the canvas. Every card was broken there.

What changed:

- `layer()` in `core.js`: without the API the element makes a `<div class="dp-canvas … dp-layered">` in place of the canvas, and a plain canvas under the children. The card's `paint()` is unchanged. The context gets a `drawElementImage()` that sets a CSS `matrix()` and opacity on the real element from the context's transform and alpha, and an element with the `drawable` attribute that wasn't drawn in a frame is hidden. Measured in C157 without the API, Pixel 7 emulation: all 13 cards render with no errors, a touch on each native field reaches no event on the input, and the fare graph, zone strip, dial, repeat dots, chips and text field take real touch taps.
- A canvas that stays lost for 1.5 s is replaced by the layered card. The values are in the page's inputs, so they carry over (live check).
- Before the elements are defined, a picker is an empty grey card of its final size. After four seconds without the script the fields show as a styled plain form with a note. That is the only state left with the system dialog.
- The pages import with `load()`, which tries four times with a new query string. Measured: with the first two requests for `elements.js`, `core.js`, `words.js` or `stage-2d.js` answered 500, both pages still ended with every card (Chromium fetches a failed dependency again).
- What the layered card loses: anything the card paints over an element is under it, and a ghost copy for a slide holds only the painted part.

Not verified: any of this on the phone, and which of the three states the phone was in.

## Not verified

- A159: whether the touch guard keeps the Android date, time, datetime-local, month and week dialogs shut. Measured in C157 with a Pixel 7 emulated (2026-12-19): `(pointer: coarse)` matches, a tap on each card's field fires no `pointerdown`, `click` or `focus` on the input, and the input is not read-only and still validates. What is left is the phone itself; finger drags on the strip and the drums (`touch-action` is `pan-y` on the strip and `none` on the drums); frame rates.
- The back button restoring values on the phone (the cards re-read their inputs on `pageshow` when `persisted`).
- Screen readers. Days have an `aria-label` with the date, price and state, and `aria-pressed` on the ends of a range.

## For the index

- Forms: a native date, time, datetime-local or month input works as the field of a drawn card, with validation, reset, disabled and FormData unchanged (`/date-pickers/`).
- Hit testing: many elements can share one CSS box and be hit where each is drawn, scaled or squashed (`/date-pickers/`, strip and drums).
- Layout inside a drawable canvas: `position: absolute` computes to `static`; block children shrink to fit; children's `offsetParent` is the canvas only when the canvas is a containing block.

## One page per picker (2026-12-19)

Paul asked for each picker as its own demo in the list of all pages, with /date-pickers/ and /date-patterns/ as the pages that gather them. Thirteen pages, each with the one card, its listing, the checks for that card and its findings: /stay-picker/, /fare-picker/, /table-picker/, /meeting-picker/, /alarm-picker/, /report-picker/, /week-picker/, /statement-picker/, /birth-picker/, /when-picker/, /zones-picker/, /clock-picker/, /repeat-picker/. The two older pages keep every card and link to each page.

- The checks aren't copied. A single page loads `/date-pickers/checks.js?only=stay` (or `/date-patterns/checks.js?only=zones`), and the file runs the checks whose names start with that card's name, plus the first and the last.
- Run with a Pixel 7 emulated, two checks on the hotel card failed: they expected the date field to be hit, and on a touch screen the stylesheet takes it out of hit testing. They now accept the field's label there. They would have failed on the phone on /date-pickers/ too.
- Measured in C157, Pixel 7 emulation, 2026-12-19: every check passes on all thirteen pages apart from the language model one on /when-picker/, which is expected in the test browser.

## Lost canvases in an Android in-app browser (2026-12-22)

`npm run reports` on 2026-12-22: /alarm-picker/ on the live site lost its 2D context at 1.4 s, 1.9 s and 2.5 s, the guard stopped drawing, and three more losses followed with 2, 3 and 4 contexts made. A second visit at 01:54 lost it once at 2.9 s. Both have the user agent of an Android WebView (`; wv`, `Version/4.0 Chrome/159`, Android 10), which is an app's built-in browser and not Chrome. No readback came before any loss. In 14 days of reports no picker page lost a context in Chrome on Android.

- Cause: not found. I can't lose a context in the test browser. The half-second rhythm is the restore and the next paint, so each paint in that WebView loses the canvas. I don't know whether that is the alarm card's drawing (36 buttons drawn with alpha and an uneven scale, about 26 parked with `updateElementGeometry()` each paint) or every drawable canvas in that WebView. The only other WebView losses in the reports are on /archive-well/, after `getImageData()`.
- My bug, found in the same reports: every loss starts a 1.5 s timer in `mount()`, and each timer rebuilt the card. Three losses made three layered cards and four contexts. It is rebuilt once now (measured: three `contextlost` events 0.5 s apart, one new context).
- The layered card's plain canvas can be lost too. The root then gets a flat background so the white numbers of the alarm can be read.
- A card now sends a `picker-lost` report at a loss: the card, drawable or plain canvas, paints made, milliseconds since the last paint and how long it took. The next visit from that browser will say whether the loss follows the first paint.
- /date-patterns/, 2026-12-20, a visitor with no user agent, no API and no stylesheet: the plain canvas was in flow, so it made its root taller, the resize observer made the canvas taller, and the canvas reached 1,790 by 490,344 pixels. The canvas is out of flow by inline style now and is never sized past 4 megapixels (measured without the stylesheet: four canvases, the largest 928 by 293). The same visit threw `arc()` with a negative radius in `repeat.js`, which is clamped.
- /date-pickers/, Chrome 162 on Android, 2026-12-22: nine cards estimated at 97 MB against a budget of 96. Not changed here. The single pages are 5 to 8 MB each.

Not verified: the cause on the phone. What would settle it: open /alarm-picker/ in Chrome and in the app's browser on the same phone, and read the `picker-lost` reports.
