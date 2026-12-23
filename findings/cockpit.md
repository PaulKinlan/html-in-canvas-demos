# /cockpit/: a cockpit with a windscreen display

Built and measured 2026-12-23 in the headless test browser (Chromium 157, software rendering), at 412 px wide. Idea 29 of the ambitious list. Rebuilt the same day with three.js, after Paul said it was the weakest of its group.

Two drawable elements are in one WebGL canvas: a `section` of 372 by 101 CSS pixels on a curved screen, and a `form` of 232 by 184 on a flat touchscreen inside the steering wheel. `HTMLSurfaces` from `/lib/html3d.js` uploads them and keeps their hit boxes on their shapes. The windscreen display is another mesh that reads the speed button's part of the first texture. The car, the island and everything on it are built in code (`cabin.js`, `route.js`, `world.js`). The world is drawn into its own target first, so that rain on the glass can bend it.

| What | Result | How it was tested |
|---|---|---|
| Tap the speed button on the curved screen | the units changed | Script with touch taps |
| Tap its copy in the windscreen | nothing changed | Script |
| Second copy of a texture in the scene | only the canvas is found | Live check |
| One flat hit box on the curved screen | 42 of 148 places right | Live check, expected to fail |
| Hit box laid against the curve at each press | 148 of 148, leaving out places within 1.5 px of an edge between buttons | Live check |
| Every tab, switch and slider on the touchscreen, by touch | each one changed | Script |
| Drag the speed range by touch | 70 to 13 | Script |
| Turn the rim by touch | the wheel turned, the page didn't scroll | Script |
| Drag up from the dashboard by touch | the page scrolled | Script |
| Lane keeping for one whole lap at 45 mph, and again at 90 | never more than 0.3 m from the middle of the lane, and never inside another car | Script |

The first version worked out the road, the sky and the dashboard for every pixel in one shader. Paul's phone (Chrome 161) reported 34 paints a second with 1.2 ms of script each, on a canvas of 1248 by 2160.

## For the index

- An element shown twice with one interactive copy needs nothing special in WebGL: read its texture twice and call `updateElementGeometry()` for one of them.
- `touch-action: pan-y` on a canvas also lets a vertical drag on a drawn steering wheel scroll the page. Calling `preventDefault()` in a `touchstart` listener that isn't passive, only when the finger lands on the rim, stops that and leaves scrolling everywhere else.

## Not verified

- Frame rate of the rebuilt page on the phone. The page sends `cockpit-perf`, with the level of detail it settled on (0 is the best of four).
- The sound. The test browser has none.
- Whether the display is readable in bright sun outdoors.

## Open ideas

- Tilt the phone to steer.
- A second display that takes presses, to compare the two.
