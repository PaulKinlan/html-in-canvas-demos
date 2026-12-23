# A form on a soap film (`/soap-film/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. It drew 49 paints a second on my phone (Chrome 161, Android, 2026-12-23).

| Question | Result | Notes |
|---|---|---|
| Can the colours come from a thickness and nothing else? | yes | One value for each point, in hundreds of nanometres. Two-beam interference at 635, 535 and 445 nm, averaged over five nearby wavelengths so that thick film fades. |
| Do letters stay readable on it? | yes, as very thick film | Ink adds 1,300 nm, where the colours fade towards white. It's also given more light than thin film, which isn't physical: without that the letters came out grey. Thinner letters weren't tried. |
| What moves it? | its weight | Thick parts sink and thin parts rise to the height where they belong. Thin film peels off the frame. |
| Can it be popped while the form keeps working? | yes | The hole is only in the drawing. The form's hit boxes don't change. |
| Does it stop drawing? | yes | 40 seconds after the last input. With reduced motion the film is still. |

## Found in the review of 2026-12-23

- An up and down drag scrolled the page instead of drawing. Since the 2026-12-23 review `lib/drag-draws.js` cancels the scroll when the finger goes down on bare canvas. On the heading or a control it still scrolls. Checked with simulated touch in headless Chromium 159: a 200 px vertical drag moved the page 0 px and sent no `pointercancel`.

## Not verified

- Touch on the phone, beyond opening the page.

## Open ideas

- A soap bubble that carries one control.
- Blow on it with the microphone.
