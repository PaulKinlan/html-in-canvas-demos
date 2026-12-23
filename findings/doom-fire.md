# Doom fire on a live page (`/doom-fire/`)

Measured in C157 (Chromium 157 headless shell, software rendering, 412 px wide and 1000 px wide) on 2026-12-23. Not yet run on the phone.

The fire is the algorithm from the 1993 game as Fabien Sanglard described it in "How DOOM fire was done": every cell copies its heat (0 to 36) into the row above, shifted a random step `r` from 0 to 3 (`x - r + 1`), and loses one unit when `r` is odd.

## Porting the fire to a fragment shader

All rows below were measured by the page's live checks, in JavaScript, on an 80 by 120 grid after 300 steps.

| Question | Result | Notes |
|---|---|---|
| Does "each cell copies from one random cell below" look like the original? | no | It comes out in horizontal bands. The heat changes 1.84 times as much going up as going across. The original is 0.95. Neighbours often copy the same cell below, so a value spreads sideways row after row. Picture: `original-vs-first-shader.png` in the project files. |
| Does it work if each cell below rolls its own `r`, as in the original, and each cell looks at the four cells below that could have chosen it? | yes | 0.98 up over across, no bands. The last of them in the original's order wins, a cell nobody chose keeps its old heat, and a cold cell writes 0 straight up. |
| Does the loss have to come from `r & 1`? | yes | With the loss rolled separately, the flames were 77 rows high (by the half-alight row) against 65. Which writer wins depends on `r`, and so does the loss, so the two are linked. |
| Is the shader's version the same as the original? | as the original written into a second grid | 33 and 34 rows (all the heat divided by a full column's worth). |
| And the original as it was written, in place? | it burns about a third higher | 44 rows. Heat that moves right lands in a column the loop hasn't reached yet and moves again in the same sweep. 27.5% of cells aren't written in a frame and 23% are written more than once (measured in a separate script, not on the page). A loss of 0.39 a step in the shader's version gives 44 rows. |
| Does setting the bottom row to 0 put it out, as in the original? | yes | 114 steps, 1.9 s at 60 steps a second. |

## Burning the form

| Question | Result | Notes |
|---|---|---|
| Can the form's own picture be the fuel? | yes | The burn pass samples the picture's alpha (paper) and how dark it is (ink). No readback. |
| Do edits change what burns? | yes, by construction | Typing and sliding each raise a `paint` event that names the form (live check). The next upload is what the shader reads. |
| Does the note come back exactly after it's burnt? | yes | It's only ever drawn from the form's picture through a burn value, and the value counts back to 0. Screenshots 7.5 s after putting it out look the same as before it was lit (compared by eye). |
| Do burnt-away controls still work? | yes | Nothing moves, so the hit boxes stay where the controls are laid out. Not changed: setting `inert` on them needs the burn grid on the CPU. |
| Memory and contexts | 1 WebGL context, 14 MB, 1.73 MP at 412 px wide and scale 2.625 | `npm run check:jank`. |

## Things that bit

- The first shader version had horizontal streaks, and the first fix (rolling the loss separately) made the flames too tall. Both only showed when I ran the original next to it in JavaScript, which is why the live checks do that.
- The original's flames lean left by half a cell a row. With the paper in the way that burned a sharp diagonal hole, so the Wind slider starts at half a cell to the right, which cancels it. The slider at the centre gives the original's lean.
- At the top of the "How high it burns" slider the base fire covered the whole note. The slider stops at a loss of 0.34, a little above the original's height.

## Found in the review of 2026-12-23

- The burnt edge's noise used the old `fract(p * vec2(123.34, 456.21))` hash, missed by the fix that went round the other pages. Neighbouring cells can round it differently on a phone GPU, which showed as a line down the page on /aurora-type/. It uses the whole-number hash now. Not yet looked at on the phone.
- The fire's dice used it too, and there two cells have to get the same roll for the cell below them, or a flame is copied twice or lost.

## Not verified

- Speed on the phone: the page sends a `doom-fire-perf` report after 2.5 seconds of drawing.
- That touch works for a drag on the paper. A drag on the paper lights a line in any direction. Below the paper a finger scrolls the page. A press on the paper away from the controls lights it in the test browser.

## For the index

- Effects: a scatter algorithm (each cell writes to a random neighbour) can be run in a fragment shader by letting each source roll its choice and each destination check which sources chose it. Copying from one random source gives a different picture (horizontal bands).
