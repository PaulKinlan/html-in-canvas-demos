# Date patterns beyond the calendar (`/date-patterns/`, `lib/date-pickers/words.js`, `zones.js`, `dial.js`, `repeat.js`)

Results are measured in C157 (headless Chromium 157 driven by Playwright, mouse and an emulated Pixel 7) on 2026-12-19. Nothing here has been run on A159. The page is the second batch after [date-pickers.md](date-pickers.md) and uses the same library, custom elements and touch guard.

## What the page is

Four custom elements from `lib/date-pickers/elements.js`, each round inputs written in the page's HTML:

| Element | Inputs | Pattern and where it's from | What the canvas adds |
|---|---|---|---|
| `<when-picker>` | `text`, `datetime-local` | A date typed in words (Todoist quick add, Fantastical, chrono) | Marks under the read words inside the text field, six weeks of day buttons, an arc from today |
| `<zones-picker>` | `datetime-local`, `range` | Every zone's day as a strip (World Time Buddy) | Four strips coloured asleep, up, at work, with one column for the moment |
| `<clock-picker>` | `time` | Clock face, hours then minutes (Material on Android) | The face and hand. 24 buttons in one CSS box |
| `<repeat-picker>` | two `date`, `number`, `select`, checkboxes, `hidden` | Custom repeat (calendar apps, iCalendar RRULE) | Fourteen weeks of dots with every occurrence, tappable |

## Results

| Question | Result | How |
|---|---|---|
| Can a canvas highlight part of a native text input? | Yes, measured. It paints a rounded mark at the x that `measureText()` gives in the input's own font, then draws the input, whose background is transparent. Over "Friday" the pixel is rgb(255,224,138), over an unread word it is the card's colour. The input is hit where drawn and typed into. | check "Words: typing writes…" |
| Do the rules read ordinary phrases? | 12 of 12 tried, and 2 phrases with no date give nothing ("banana", "31 feb"). About 40 lines of rules, English only, day/month order. | check "Words: twelve phrases…" |
| Is the built-in language model there for the rest? | Not in the test browser: `LanguageModel.availability()` is "downloadable". The card only asks when it is "available". | expected-fail check |
| Can a native range input be the handle of a drawing? | Yes, measured. The range writes the `datetime-local` input and the column eases to it. A drag on the strips writes the same input. | check "Zones: a drag…" |
| Can two sets of buttons share a clock face? | Yes, measured. All 24 have one CSS box. The set in use is drawn on the circle and hit there. The other set is disabled and parked, and isn't hit. | check "Dial: 24 buttons…" |
| Do radios stay out of the form data without losing their group? | Yes, measured: `form="<an id that matches no form>"` plus a name. The form data is only `collect=…`. | check "Dial: the shop's hours…" |
| Does a hidden input in the canvas work? | Yes, measured. It isn't drawn and it's in the FormData (`rrule=FREQ=WEEKLY;INTERVAL=2;BYDAY=TH,SA;UNTIL=20270213`). | check "Repeat: the rule…" |
| Does a touch reach a native date field? | No, measured with a Pixel 7 emulated: no `pointerdown`, `click` or `focus` on any of the four fields. | `/tmp` script, and check "A touch on a date field…" |

## Things that bit

- Writing the `datetime-local` input from the text fires its `input` event, and the card's own listener for that event cleared the marks. A flag says who is writing.
- A press on a painted region lands on the empty `<div>` that reserves its space, not on the canvas, so `e.target === canvas` is false. Test for "not a control".
- With these four cities there is no hour when nobody is asleep (awake taken as 07:00 to 22:00), so the "kindest hour" is the best score, not a perfect one.
- A time with no day ("at 9") has to mean the next time the clock shows it, or it is in the past half the time.

## Not verified

- A159: finger drags on the clock face and the strips, the on-screen keyboard over the text field, and that Android's own dialogs stay shut.
- The language model path. It needs a browser where `LanguageModel.availability()` is "available".
- Screen readers: the range input's name, the day buttons' labels and the repeat map's `aria-label` listing the next four classes.
- Languages other than English for the rules.

## Open ideas

- Two months side by side with presets down the side, the desktop booking pattern.
- A duration (`1h 30m`) and a deadline with a countdown.
- A recurring time across zones ("every Tuesday 10:00 London" through a daylight saving change), joining the zones and repeat cards.
- Ask the language model for a JSON answer with `responseConstraint` and show which words it used.

## For the index

- Forms: a canvas can paint under a native text input to highlight part of its text (`/date-patterns/`).
- Forms: a native range input can drive a drawn selection, and a hidden input inside a drawable canvas is submitted (`/date-patterns/`).
- Hit testing: a press on an undrawn layout box inside a drawable canvas targets that box, not the canvas (`/date-patterns/`, `/date-pickers/`).
