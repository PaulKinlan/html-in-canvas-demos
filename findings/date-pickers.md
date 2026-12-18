# Hotel date pickers (`/date-pickers/`, `lib/stay-dates.js`)

Results are measured in C157 (headless Chromium 157 driven by Playwright, mouse and emulated touch at 412 px and 860 px) on 2026-12-18, unless marked otherwise. Nothing here has been run on A159. The ecosystem notes behind the page are in [docs/date-pickers.md](../docs/date-pickers.md).

## What the page is

One booking form with four inputs, `<input type="date">` twice (check in, check out), `time` (arrival), `datetime-local` (airport pickup in Lisbon time) and `month`. After each input is an empty `<canvas content="drawable" layoutsubtree>` that `lib/stay-dates.js` fills with `<button>` elements and draws:

- `StayCalendar`: a month (two at 620 px and wider) of day buttons with the nightly price inside, a price field blurred from cheap to dear under them, a band from check-in to check-out that eases to new days and previews on mouse hover, sold-out nights that pulse in the warning colour when they are inside the stay, days that slide in on a month change and shake when refused.
- `ArrivalSlots`: slots from the input's `min`, `max` and `step`, each on the colour of the sky at that time, with a sun (a moon after dark) that moves to the chosen slot.
- `FlightPickup`: the flights landing on the arrival day placed on a 24 hour line by landing time, in lanes. A tap sets the pickup 40 minutes after landing, rounded up to the input's `step`.
- `MonthPrices`: twelve month buttons with bars for the lowest and average nightly price.

Four brands (this site, a hotel, a hostel, a chalet) are four sets of CSS rules on the form.

## Results

| Question | Result | How |
|---|---|---|
| Are buttons laid out by CSS inside a drawable canvas drawn and hit tested where the canvas draws them? | Yes | Live check: `elementFromPoint()` at three drawn days returns those buttons |
| Does a rule in the page's own stylesheet reach the drawn buttons? | Yes. A class on the form that sets `.sd-day { background: red }` changed the drawn pixel from transparent to red with no call to the canvas | Live check, pixel from a `drawImage()` copy |
| Can the canvas take its own colours from the brand stylesheet? | Yes. Custom properties read with `getComputedStyle()` on the canvas at paint time. `--band: rgb(0, 255, 0)` gave rgba(0, 255, 0, 230) under the band | Live check |
| Do taps on the drawn days write the inputs the way typing does? | Yes. Events: `in:input, in:change, out:input, out:change` | Live check, and `touchscreen.tap()` in a 412 px touch context |
| Does typing into the input move the calendar? | Yes, to the month of the typed date, with the day marked | Live check |
| Can the hotel's rules use the browser's validation? | Yes. Closed to arrival, minimum stay and sold-out night through `setCustomValidity()`, check-out before check-in through a moved `min` (`rangeUnderflow`). `checkValidity()` fires `invalid` on the field and `requestSubmit()` does not submit | Two live checks |
| Does `form.reset()` bring the picker back? | Yes, after waiting one task: the `reset` event fires before the values change | Live check |
| Does a value restored by the back button reach the picker? | Yes. After going to `/start/` and back, the inputs held 2027-03-10 to 2027-03-12 and the calendar showed March 2027 with the day marked | Playwright script, not a live check |
| Does `<fieldset disabled>` reach buttons inside a canvas inside it? | Yes. 31 of 31 day buttons matched `:disabled`, a click changed nothing, `FormData` was empty | Live check |
| Do `min`, `max` and `step` on a time input give the slots and the errors? | Yes. 18 slots from 15:00 to 23:30, 15:10 is a `stepMismatch`, raising `min` to 18:00 disables 6 | Live check |
| Does a `datetime-local` pickup stay on the step and follow the arrival day? | Yes, after rounding the landing time plus 40 minutes up to 15 minutes. A first version set 07:05 and the field reported `stepMismatch`, which is how I found it | Live check |
| Is Temporal there for the time zone? | Yes in C157. Lisbon 10:00 on 1 July 2027 is 09:00Z, on 1 December 10:00Z, and the `Intl` fallback gives the same instant | Live check |
| Does the `formdata` event let the form send nights, total and the pickup in UTC? | Yes, and it fires for `new FormData(form)` as well as on submit | Live check on the page's form, read only |
| Does `position: absolute` work on a child of a drawable canvas? | No (expected fail). Computed `position` is `static`, so the previous and next buttons moved into a grid row | Live check |
| Is a block child of a drawable canvas as wide as the canvas? | No (expected fail). A `<div>` in a 200 px canvas was 32 px, the width of its text. `width: 100%` gives 200 px | Live check |
| Draw size at device scale 2.625 | 0 calls with no size | `node tools/draw-size/audit.mjs /date-pickers/` |

## Things that bit

- The first layout had the month grid and the slot grid at their content width. Children of a drawable canvas shrink to fit like an absolutely positioned box, so every grid sets `width: 100%`.
- The month arrows were `position: absolute`, which computes to `static` there. They sit in a three-column header row now.
- The paint loop only runs while the canvas is on screen (`lib/stage-2d.js`), so a script that checks the band's animation on a canvas below the fold sees it stop part way.
- A night and a day are different. The picker refuses a sold-out night as the first night (it shakes), but allows it as the check-out day. A sold-out night in the middle is allowed by the picker and reported by validation, because typing can make the same stay.

## Not verified

- Anything on A159: touch on the drawn days, the system date, time and datetime-local dialogs opening from the fields and moving the canvas, whether the system dialog follows `color-scheme` and `accent-color` per brand. Open the page on the phone and tap each field.
- The back button restoring values on the phone, where the page may come from the back/forward cache (the `pageshow` listener handles that case, not run).
- Screen reader output for the day buttons (each has an `aria-label` with the date, price and state, and `aria-pressed` on the two ends).
- Frame rate of the band, sun and slide-in on the phone.

## For the index

- Forms: inputs keep validation, reset, restore, `formdata` and `fieldset disabled` while a canvas draws their picker (`/date-pickers/`).
- Styling: page CSS reaches drawn elements; canvas-drawn parts read custom properties per paint (`/date-pickers/`).
- Layout inside a drawable canvas: `position: absolute` computes to `static`, and block children shrink to fit (`/date-pickers/`).
