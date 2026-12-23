# Star book (`/star-book/`)

Idea 5 of the "Paper, dioramas and pop-up books" group. A star book opened through 360 degrees: six leaves round a spine (five drawn from one `div`, plus the covers), and in each gap a live tab panel with a snowbank in front of it, all on one ElementGL canvas through `lib/paper-stage.js`. The stalls of a winter fair: a pie order, a letter, a rink slider, lights checkboxes, carols radios and a countdown clock. The tab list under the canvas is ordinary HTML.

Question: can six live panels arranged radially in 3D share one canvas and keep focus order sensible as the star turns?

## Results

Measured in headless Chromium 159.0.8154.112 (SwiftShader), 2026-12-23, at 412 px wide and device scale 2.625.

| What | Result |
|---|---|
| A press on an inert drawable panel (live check, 2D canvas) | Reached the canvas. On the live panel it reached the panel |
| Tab from the selected tab (Playwright keyboard) | Stall 0: pies, Add a pie, then out of the canvas. After two arrow presses (stall 2 at the front): the rink slider, then out. The five inert stalls were skipped. With the tab list after the canvas in the DOM (my first version) Tab went from the tabs straight past the canvas |
| Six drawable panels changed at once (live check) | 6 of 6 named in one paint event's `changedElements` |
| Panels facing the camera, 72 angles (live check, hit matrices) | At most 3 at once; the front stall faced it at every angle |
| CDP touch on "Add a pie" in the front stall | 2 to 3 pies, focus on the button |
| Touch drag right across the star | Turned 60 degrees and settled on stall 5 (Clock), whose tab was selected |
| Touch tap on a side stall | Turned back to it. In the first version the same tap also pressed "Add a pie" (3 to 4), because the panel stopped being inert on `pointerup` and the tap's click was hit-tested after that. With the panel kept inert until the star stops: the star turned and nothing was pressed |

## How it's built

- Painter's order by azimuth: things are drawn by how far round the star they are from the camera's angle, furthest first. A leaf goes between the two stalls it divides, and in each stall the snowbank and the panel swap order depending on whether the stall faces the camera.
- A leaf that is seen from its other side is drawn from the outer edge back to the spine, so its picture isn't mirrored. A panel that faces away is drawn as plain paper (`side: 'paper'`) with no hit box.
- The camera stands back while the star turns and moves in on the front stall when it stops.
- The clock ticks only while the canvas is on screen (IntersectionObserver).
- 23 Dec 2026 quality pass: the drawing order alone let panels and leaves cut through each other at some angles. `paper-stage.js` now has a depth buffer (see `findings/paper-book.md`). The leaves are printed with a night village and the mat is snow, and the camera stops further back so the shape of the star shows.

## For the index

- `inert` on a drawable child takes it out of the focus order and out of hit testing in a WebGL canvas, while it keeps drawing and updating.
- A touch tap's click is hit-tested after `pointerup`. If `pointerup` makes something pressable under the finger, the same tap presses it. Change what's pressable after the click, or when an animation ends.
- For sheets standing on edge round an axis (a star book, a carousel of fins), order by angle from the camera, not by distance.

## Not verified

- Frame rate with six panels on my phone, and whether six textures this size are a problem there.
- Tilt to move round the star (`deviceorientation`).
- Screen reader behaviour of tab panels drawn in a canvas while five of them are inert.

## Open ideas

- Real layered scenes in each stall (two or three cut-outs at different depths) using the same element more than once.
- Open and close the star from the shut book, with the leaves fanning out.
