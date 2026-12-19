# What date pickers do, and what the browser's own inputs already do

Notes I made before building [/date-pickers/](https://html-in-canvas.page/date-pickers/) (2026-12-18). The question was which parts of the date pickers that products build need a library, and which parts the platform's `<input type="date">`, `time`, `datetime-local`, `month` and `week` already handle if a canvas only does the drawing. Library features come from each project's documentation and package pages, read on 2026-12-18. I didn't run the libraries.

## What the libraries offer

| Library | Range | Blocked days | Time | Time zones | Theming |
|---|---|---|---|---|---|
| [react-day-picker v9](https://daypicker.dev/v9/start) (now published as `@daypicker/react`) | `mode="range"`, `excludeDisabled` for ranges that cross a disabled day | `disabled` takes matchers: dates, `before`/`after`, `dayOfWeek` | No | Added in v9 ([changelog](https://daypicker.dev/changelog)) | CSS classes and variables |
| [MUI X Date Pickers](https://mui.com/x/react-date-pickers/) | Range pickers are in the paid Pro package | `shouldDisableDate` | Time and date-time pickers | Through date library adapters | Theme object |
| [React Aria `DateRangePicker`](https://react-aria.adobe.com/DateRangePicker/useDateRangePicker.html) | Two `DateField`s plus a `RangeCalendar` popover | `isDateUnavailable` | `hasTime` | `@internationalized/date` zoned values | Unstyled hooks |
| [flatpickr](https://github.com/2web/flatpickr) | `mode: "range"` | `disable` with dates, ranges or a function | Yes | No | Themes as CSS files |
| [Litepicker](https://www.npmjs.com/package/litepicker) | Yes, two months, `repick` | Lock days ("booked days"), min and max days for a selection | No | No | CSS |
| [Easepick](https://www.cssscript.com/data-time-picker-easepick/) | Range plugin, tooltip with the number of days | Lock plugin | Time plugin | No | CSS, shadow DOM |
| [vue-hotel-datepicker](https://www.npmjs.com/package/vue-hotel-datepicker) | Check-in and check-out | Booked dates, per-period minimum nights, weekly arrival day (Saturday to Saturday) | No | No | CSS |

## What hotel booking engines add

- A price on each day, usually the lowest rate, with the cheapest days or week marked. [Exely](https://exely.com/help/347639/) highlights the cheapest week. [Mirai](https://mirai.com/blog/mirai-pricing-calendar-now-available) leaves unavailable dates unpriced and says the prices are approximate, for how many nights and whether tax is in.
- A minimum stay shown once an arrival day is picked, and a maximum stay ([Seekda](https://seekda.com/en/post/offers-packages-optimized-calendar-display)).
- Rules that depend on the arrival day: closed to arrival, closed to departure, arrival only on some weekdays.
- The difference between a night and a day. A sold-out night can't be the first night of a stay, but it can be the day you leave.

## Guidance on when to use a calendar at all

The [GOV.UK dates pattern](https://design-system.service.gov.uk/patterns/dates) uses a calendar only for a recent or near-future date, or when the day of the week or dates in relation to each other matter, and says users must be able to type the date as well. A hotel stay is all of those. A date of birth isn't.

## What the platform does

| Need | Platform feature | Notes |
|---|---|---|
| Store the value, submit it, restore it after back | `<input type="date">` and friends, `name`, the form | Values came back after going back in headless Chromium 157 (measured on /date-pickers/) |
| Earliest and latest date, slot size | `min`, `max`, `step` | `rangeUnderflow`, `rangeOverflow`, `stepMismatch` with the browser's own messages |
| A hotel rule | `setCustomValidity()` | Gives `customError`, `:user-invalid`, blocks submit, fires `invalid` |
| Clear back to the first values | `form.reset()`, `defaultValue` | The `reset` event comes before the values change, so a listener has to wait a task |
| Turn a group off | `<fieldset disabled>` | Disables buttons inside a canvas inside it as well |
| Add computed fields to what is sent | The `formdata` event | Fires for `new FormData(form)` as well as on submit |
| Time zones | `Temporal.PlainDateTime` and `ZonedDateTime` | Shipped in Chrome 144 ([InfoQ](https://www.infoq.com/news/2026/02/chrome-temporal-date-api)). `datetime-local` has no zone, so the page decides whose clock it is |
| Typing, the system picker | The input's own field | The system picker can't be styled beyond `color-scheme` and `accent-color` ([one summary](https://blog.openreplay.com/custom-date-picker/)) |

What none of the inputs do: show more than one value on one calendar (a range is two inputs), show data on a day (a price), say why a day can't be picked, or look like the brand. That is the part a canvas draws on /date-pickers/, with the native input as the field of each card and buttons for the days and times, which the page's CSS styles.

## Week, month and date of birth (added 2026-12-19)

Where a week is the unit: meal kit and veg box deliveries, timesheets, sprint planning, delivery promises quoted as a week number, school timetables. The input holds an ISO 8601 week (`2026-W53`): it starts on Monday and belongs to the year its Thursday is in. [MDN on the week input](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/week) says it's for a year and a week number with no day, and that browsers without it fall back to a text field.

Where a month is the unit: bank statements, payslips, budgets, work and address history, flexible travel ("any time in May") and card expiry. [MDN on the month input](https://developer.mozilla.org/en-US/docs/Web/HTML/Element/input/month) notes that support is uneven, which is one reason sites build their own.

Date of birth:

- GOV.UK tested drop-downs on Register to vote and found the year list (115 years) slow. A typed year tested better, and the pattern became three typed boxes. ([Asking for a date of birth](https://designnotes.blog.gov.uk/2013/12/05/asking-for-a-date-of-birth/))
- The US Web Design System's memorable date pattern says three text fields are the easiest way to enter most dates, and keeps a date picker for scheduling. ([Date of birth pattern](https://designsystem.digital.gov/patterns/create-a-user-profile/date-of-birth/))
- Vitaly Friedman's review argues against calendars and drop-downs for a birthday and against pre-filling any date, because every default is a guess. ([Birthday picker](https://smart-interface-design-patterns.com/articles/birthday-picker/))
- Alberta's design system adds that a typed field doesn't stop a future year, so the page has to check it. ([Ask a user for a birthday](https://design.alberta.ca/examples/ask-a-user-for-a-birthday))

What `/date-pickers/` does with that: the field is a native date input that starts empty and can be typed, with `min`, `max` and `autocomplete="bday"`. For a tap, the choice is split into decade, year, month and day, each one screen of buttons, so there's no list to scroll and no default to undo.

## Patterns beyond the calendar (added 2026-12-19)

- Typed in words. Todoist's quick add reads the date out of the task text and highlights the part it read, and Fantastical does the same for events. ([MacStories on building a natural language parser](https://www.macstories.net/ios/things-automation-building-a-natural-language-parser-in-workflow/), [The Sweet Setup on Todoist](https://thesweetsetup.com/using-natural-language-with-todoist/)). The chrono library is the usual JavaScript parser, and a [Discourse proposal](https://meta.discourse.org/t/natural-language-processing-for-date-chooser/199608?tl=en) asks for "next friday at 10am" beside its calendar.
- Clock face. Android's time picker has a dial and a typed input, and Material says the dial should not be the only way in. ([Android time pickers](https://developer.android.com/develop/ui/compose/components/time-pickers), [Material 2 time pickers](https://m2.material.io/components/time-pickers))
- Time zones. World Time Buddy lines up each city's day and moves one slider across them, with work hours marked. A [GNOME Calendar issue](https://gitlab.gnome.org/GNOME/gnome-calendar/-/issues/38) asks for the same in its event dialog.
- Repeats. Calendar apps store an RFC 5545 RRULE: a frequency, an interval, days and an end. ([MUI scheduler on recurring events](https://mui.com/x/react-scheduler/recurring-events/))

`/date-patterns/` builds one card for each on the native inputs.

