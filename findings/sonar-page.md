# A dark page you find by its echoes (`/sonar-page/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a form's picture be the walls of a wave simulation? | yes | Ink holds the water at zero. One cell for every 2 CSS pixels, 240 steps a second. |
| Does a thin border hold? | yes, 3 px | A wave from outside the text field lights its border and not its text. |
| Does an edit change the walls? | yes | The walls are read again on the first step after a `paint` event that names the form. |
| Do the controls work in the dark? | yes | Real touch and mouse: type in the field, tick the box, press the button, drag the slider. |
| Can the form be found by sound alone? | not known | It needs a person. The audio context starts after the tick, and the notes are scheduled. Nobody has listened to it. |

## Things that bit

- A button with a border is a sealed box. A wave that started in the middle of it never got out, so its main wave starts just above it.
- Sharp corners on a coarse grid leave combs of short waves. A little viscosity between neighbouring cells removes them.

## Not verified

- Speed on the phone: `sonar-page-perf` report after 2.5 seconds of waves. The test browser draws about 8 frames a second.
- What it sounds like.

## For the index

- An element's picture works as the boundary of a GPU simulation as it is, and an edit moves the boundary on the next step (Chromium 157).

## Open ideas

- Let the echoes drive vibration on a phone, so the form can be felt.
