# A form that lights a church (`/stained-glass/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can a form's picture be the light source of a scene? | yes | The floor, the beams and the dust read it at the place where the sun's ray came through the wall. |
| Can CSS set the shape of the window? | yes | The alpha of the form's `border-radius` cuts the hole in the wall. |
| Does one colour input recolour everything? | yes | Every pane is `oklch(from var(--tint) ...)`. One property change raises one `paint` event. |
| Does the light soften with distance? | yes | Mipmaps of the form's picture, a smaller one for light that has gone further. No blur passes. |
| Are the controls easy to use? | yes | The camera faces the wall, so the hit box is a plain translation. |

## Not verified

- Speed on the phone: `stained-glass-perf` report after 2.5 seconds.
- The native colour picker on the phone.

## For the index

- An element's picture can light a scene: project it along the light's direction and read a mipmap by distance (Chromium 157).

## Open ideas

- A video in one of the panes, so that the room flickers.
- The visitor's own local time as the starting place of the sun.
