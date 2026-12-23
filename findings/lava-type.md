# A form in molten rock (`/lava-type/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can ink be a source of heat that outlives it? | yes | Ink holds the heat texture at about 0.95. When a word is deleted its heat stays, runs on and cools. |
| Can one value give the colour, the crust and the light? | yes | Colour is a power curve for each of red, green and blue. Cracks open to a width set by the heat. An eighth-size blurred copy of the glow lights the rock. |
| Do labels stay readable? | only with help | Lava from the slider ran over the button's label. In the bottom 140 px it now runs at 12% of the speed and cools four times as fast. |
| Is the crust worked out every frame? | no | Two layers of Voronoi plates are drawn once at setup, as a distance to the nearest crack. |
| Does it stop drawing? | yes | 40 seconds after the last input. |

## Not verified

- Speed on the phone: `lava-type-perf` report after 2.5 seconds.

## Open ideas

- Lava that piles up behind words, using height as well as heat.
- Rain on it, with steam.
