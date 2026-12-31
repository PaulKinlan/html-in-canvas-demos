# Form controls: what each input type is for, and why people leave it

Notes behind the pages under `/input-types/`. I keep adding to this as I read more. Each page's "Where it falls short" list comes from here, through `tools/input-types/types.mjs`.

Last read: 2026-12-19.

## What people say they can't get

- Styling is the top complaint. In the State of HTML 2024 survey, styling and customising form controls was the most-named pain point for forms (https://2024.stateofhtml.com/en-US/features/forms/). I couldn't find the 2025 results when I looked.
- Pickers are the second. The date, time and colour inputs open a dialog that belongs to the operating system. It can't be styled, it differs on every platform, and on Android it covers the screen. My own note from testing on a phone: the colour dialog is the worst of them, and the date dialog is slow for any date far from today.
- The value and the validation are the part people want to keep: an ISO date whatever the locale, `min`, `max`, `step`, `required`, the form's own submit and reset, and the browser's autofill. Rebuilding a control as `div`s loses all of that, and form-associated custom elements get the form value back but not autofill.
- Autofill inside shadow DOM has been unreliable across browsers, which is the reason `<canvas-input>` keeps its inputs in the light DOM. Chrome's `:autofill` matches a native control in a shadow tree, but password managers and Safari and Firefox have had open bugs finding fields there. I have not re-tested each browser.

## Type by type

| Type | What it is for | Why it gets replaced | Source |
|---|---|---|---|
| `number` | A quantity you could step up or down | Mouse wheel changes the value, letters such as `e` are let in, `value` is empty when the text isn't a number, trouble with some assistive technology. GOV.UK moved to `type="text" inputmode="numeric" pattern="[0-9]*"` | https://technology.blog.gov.uk/2020/02/24/why-the-gov-uk-design-system-team-changed-the-input-type-for-numbers/ |
| `date` | A calendar day as `YYYY-MM-DD` | The system picker: no styling, no prices or closed days, no range. For a date known by heart GOV.UK asks for three text fields | https://design-system.service.gov.uk/patterns/dates/ |
| `month`, `week` | A year and month, an ISO week | No picker outside Chromium on a desktop (`month`) or outside Chromium at all (`week`) | MDN compatibility tables, not re-tested |
| `time`, `datetime-local` | A time of day, a date and time with no zone | 12 or 24 hours follows the device, the picker ignores `step`, there is no time zone | HTML standard |
| `color` | One `#rrggbb` colour | The system dialog, no alpha, no palette, can't be empty | HTML standard |
| `tel` | The phone keypad | No validation or formatting by design, so libphonenumber and a country picker are added | HTML standard |
| `url` | An absolute URL | `example.com` fails without a scheme | HTML standard |
| `email` | An address, or a comma list with `multiple` | Shape check only, no typo help, the list is a plain line of text | HTML standard |
| `password` | Hidden text the password manager knows about | No reveal in Chromium, no strength, rules can't be told to a password manager | https://web.dev/articles/sign-in-form-best-practices |
| `file` | The system chooser | No preview, size, progress or removal, `accept` isn't enforced for a drop (measured on `/input-types/`) | Measured |
| `range` | A rough position | No visible value, one thumb, can't be empty | HTML standard |
| `checkbox`, `radio` | Yes or no, one of a few | Hard to restyle into switches, cards, segments and stars | State of HTML 2024 |
| one-time code | Not a type: `text` with `autocomplete="one-time-code"` | Six inputs break the keyboard's suggestion, paste and screen readers | https://web.dev/articles/sms-otp-form |

## Autofill rules I built the forms from

- Every field has an `autocomplete` value from the HTML standard's list (https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill), a stable `name` and `id`, and sits in a `<form>` with a submit button.
- Sign in: `username` on the email field even though it's `type="email"`, `current-password` on the password. Sign up and change: `new-password`. Ask for the password once. Don't block paste. (https://web.dev/articles/sign-in-form-best-practices)
- Cards: `cc-name`, `cc-number`, `cc-exp`, `cc-csc`, all text fields, `inputmode="numeric"` on the digits, never `type="number"`, and not `type="password"` for the code. (https://web.dev/articles/payment-and-address-form-best-practices)
- Addresses: `shipping` or `billing` in front of every token in the section, the contact fields included. One textarea with `street-address` copes with more address formats than numbered lines.
- Codes: one input, `autocomplete="one-time-code"`, `inputmode="numeric"`. The text message ends with `@domain #code` for WebOTP and for Safari's suggestion. (https://web.dev/articles/sms-otp-form)
- A filled field matches `:autofill` until it's edited. Firefox only matches it on username and password fields, according to the modern-web-guidance guide I read. Not re-tested.

## What I measured (see findings/input-types.md)

- Chromium 158's own card and address autofill, triggered through the DevTools protocol, filled inputs that are drawn by a canvas: 4 of 4 card fields on the drawn card, 9 of 9 delivery fields.
- It filled `cc-exp` as `08/2029` into a field with room for it, and a UK number as `7700900123` with no leading 0.
- A bare `email` token in a `shipping` section was not filled.

## Pickers by job (built 2026-12-19)

Paul's point after trying the first set on his phone: there are many ways to pick a colour, for many different jobs. The same holds for dates and times. What's built, chosen with `data-pick` on the input:

| Input | `data-pick` | The job |
|---|---|---|
| `color` | `sliders` (default) | Any colour, by hue, saturation and lightness |
| `color` | `rgb` | A brand colour you already have as a hex value |
| `color` | `wheel` | Choosing by eye: paint, lighting |
| `color` | `square` | What design tools show: saturation and brightness, then hue |
| `color` | `palette` (+ `data-palette`) | A tag, a label, a team: a handful of fixed colours |
| `color` | `shades` | A theme colour: one hue as a ramp of nine |
| `color` | `contrast` (+ `data-on`, `data-ratio`) | Text colour: only what passes on the background |
| `date` | default | A month of days |
| `date` | `strip` | A delivery or collection day in the next week or two |
| `date` | `birth` | A date decades ago: decade, year, month, day |
| `time` | default | Hours and minutes that the step allows |
| `time` | `slots` (+ `data-taken`) | A table, an appointment: one button per free time |

## What other platforms have that HTML doesn't (built 2026-12-19)

Paul asked what other platforms and frameworks do that these inputs should copy. I went through the controls a phone app gets for free and asked which native input could hold the value of each. Every one below is in `public/lib/canvas-input-kinds-pro.js` or `public/lib/canvas-input-pickers-wheel.js`.

| Control | Where it's from | The native input under it | How to ask for it |
|---|---|---|---|
| Wheels that roll and settle | iOS `UIDatePicker` in wheels style ([HIG, pickers](https://developer.apple.com/design/human-interface-guidelines/pickers), [UIDatePicker](https://developer.apple.com/documentation/uikit/uidatepicker)), Flutter [`CupertinoPicker`](https://api.flutter.dev/flutter/cupertino/CupertinoPicker-class.html) | `time`, `date`, `month`, `week`, `datetime-local` | `data-pick="wheels"` |
| Clock dial, hour then minute | Material 3 [time picker](https://m3.material.io/components/time-pickers/overview) | `time` | `data-pick="clock"` |
| Knob round an arc | Thermostats, audio apps. React Aria draws its [ColorWheel](https://react-spectrum.adobe.com/react-aria/ColorWheel.html) the same way | `range` | `kind="dial"` |
| Tape under a pointer | Weight and height screens in fitness apps. React Aria's [NumberField](https://react-spectrum.adobe.com/react-aria/NumberField.html) page lists what `type="number"` gets wrong | `number` | `kind="ruler"` |
| PIN dots and the app's own keypad | Banking apps | `password` with [`inputmode="none"`](https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/inputmode) while drawn | `kind="pin"`, `data-scramble` |
| Dialler | The phone app | `tel` | `kind="dialpad"` |
| Slide to confirm | Payment and "slide to power off" screens | a `required` `checkbox` | `kind="slide"` |
| Filter chips | Material 3 [chips](https://m3.material.io/components/chips/overview) | a fieldset of `checkbox` | `kind="chips"` |
| Faces for a rating | Feedback screens | a `radio` group | `kind="mood"` |
| Sun and moon switch | Theme toggles | `checkbox` with `role="switch"` | `kind="daynight"` |
| Command palette | Editors and design tools. Roles follow the [APG combobox](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) | `search` and its `datalist` | `kind="palette"` |
| Post box with a soft limit | Social apps | `textarea` with [`field-sizing: content`](https://developer.mozilla.org/en-US/docs/Web/CSS/field-sizing) | `kind="compose"`, `data-limit` |
| Photo framed in a circle | Every profile screen | `file`, plus a hidden input for the crop | `kind="avatar"` |

Choices I made, and why:

- A wheel column and the clock dial are one focusable element with `role="spinbutton"` ([APG spinbutton](https://www.w3.org/WAI/ARIA/apg/patterns/spinbutton/)), not a list of sixty buttons. Arrow keys, Page Up and Down, Home and End move it and `aria-valuetext` says the row. I haven't heard a screen reader read one.
- The dial and the slide switch the input's own pointer handling off (a range would read the x position, a checkbox would tick on a tap) and leave its keyboard alone. So the keyboard path is the browser's and only the pointer path is mine.
- The PIN keypad uses `inputmode="none"` to keep the phone's keyboard shut. That needs the phone to confirm.
- The week wheel is my own idea. No platform I looked at has one, and the reason people avoid `type="week"` is that nobody knows what week 3 is, so each row says the dates.
- The file chooser is the one system dialog left. There's no canvas replacement for it.

## Week of 2026-12-24

I searched for what changed this week in Open UI, the CSS forms work, Chrome's form controls and autofill. Nothing I found was dated this week. What I did find that bears on these pages:

- The colour input is getting `alpha` and `colorspace` attributes. WebKit has shipped them, Mozilla has an intent to ship, and Chromium has an [intent to prototype](https://groups.google.com/a/chromium.org/g/blink-dev/c/-vt_K4rzb6M). I measured the test browser (Chromium 158, 2026-12-24): `'alpha' in input` and `'colorSpace' in input` are both false, a value of `#ff000080` or `rgb(255 0 0 / 50%)` comes back as `#ff0000`, and `rebeccapurple` comes back as `#663399`. So any CSS colour is accepted and the alpha is dropped. A drawn picker with an alpha slider would have nowhere to put the alpha in Chrome yet, short of a second input, so I've left it on the list.
- `appearance: base` for the in-page parts of every form control is still a proposal (the CSS Forms draft and Chromium's "Base Appearance Form Controls" intent to prototype). `base-select` is the only part that has shipped. Nothing there changes what these pages do.

Built this week, from the list below, each on a page of its own:

| Control | The native input under it | How to ask for it |
|---|---|---|
| Duration: hours and minutes that aren't a time of day (iOS's countdown picker) | `number`, holding minutes | `kind="duration"` |
| Signature pad | `file`, given `signature.png` through a `DataTransfer` | `kind="signature"` |
| Seat map | a `radio` group, taken seats `disabled` | `kind="seats"`, `data-cols`, `data-aisle` |

## Week of 2026-12-31

I searched again for Open UI, the CSS forms work, Chrome's form controls and autofill. Nothing I found was dated this week, or since the last run. What the searches turned up that I hadn't noted:

- Chromium has an [intent to prototype `FormControlRange`](https://groups.google.com/a/chromium.org/g/blink-dev/c/Xg_dfObLp8c) (July 2025): a range over the text inside an input or textarea, so a page can get the rectangles of some of the text and use the Custom Highlight API on it. A drawn field could use it to mark a misspelt word or a search match inside the native input without a copy of the text on top. I measured the test browser (Chromium 158.0.8127.88, 2026-12-31): `'FormControlRange' in window` is false. So it's on the list below.
- The same run of the test browser: `CSS.supports('appearance', 'base-select')` is true and `CSS.supports('appearance', 'base')` is false. The colour input still has no `alpha` or `colorSpace` property and `#ff000080` still reads back as `#ff0000`.

Built this week, from the list below, each on a page of its own:

| Control | The native input under it | How to ask for it |
|---|---|---|
| "At least two, at most three" of a group | checkboxes in a fieldset; the first one carries the validity message | `kind="some"`, `data-min`, `data-max` |
| A file list where choosing again adds and one file can be removed | `file` with `multiple`; `files` rewritten from a `DataTransfer` | `kind="files"`, `data-max-files` |

## Ideas this points at, not built yet

- More colour pickers: one that takes colours from an uploaded image, a gradient of two colours, recent colours, alpha.
- A date picker with a price or a status under each day, and a range over two inputs (the date pickers page has the hotel version).
- Wheels that wrap round (59 back to 00), as iOS does for hours and minutes.
- A body-part picker for a clinic form (an image map over radios). The seat map is built.
- A typed-name fallback beside the signature pad, for people who can't draw one.

- A date of birth as three fields over one hidden-from-sight date input, with `bday-day`, `bday-month`, `bday-year`.
- A colour input with alpha, once Chrome has the `alpha` attribute (see the week of 2026-12-24).
- A two-step sign-in (email, then password) that a password manager still follows.
- A highlight on part of the text inside a native input (a search match, a misspelt word), once Chrome has `FormControlRange` (see the week of 2026-12-31).
- Something for a screen reader to hear when a tick past the maximum is refused in the "at least, at most" group.
- Passkeys with a real server behind `autocomplete="username webauthn"`.
