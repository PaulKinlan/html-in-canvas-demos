# Marbling a live form (`/marbling/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-22. Not yet run on the phone.

The maths follows Jaffer and Lu, "Mathematical marbling". The shader, the bake, the hit box and the patterns are my own.

| Question | Result | Notes |
|---|---|---|
| Are the inverses of a drop, a comb and a swirl exact? | yes | Live check: largest error 3.75e-6 px over 3,000 points. |
| Can an element under a warp with no single matrix be hit where it's drawn? | yes, at the pointer | The Jacobian of the inverse walk at the pointer gives a matrix for `updateElementGeometry()`. Live check: a button turned 1.6 rad is hit at its drawn place and not without the matrix. |
| Typing, ticking and pressing by emulated touch after an earlier, denser "Stone" (70 operations) and "Chevron" (68) | all worked | The output read "5 sheets for Ada, with gilt edges." |
| Taps after "Nonpareil" (114 operations) | field, checkbox and button each got their click | |
| Folding old operations into a half-float map | works | 64 operations at a time, up to 4,096 in all. |

## Things that bit

- A tine whose pull falls off as 1/d has a cusp, and a comb of them draws zigzags. A smooth profile gives the scallops real combs make.
- Next to a drop, blending the baked map mixes a displacement with a drop's own coordinates and drew a white line round the ink. The shader takes the nearest texel there.

## Not verified

- Speed on the phone. The page sends a `marbling-perf` report after its first idle moment.

## For the index

- `updateElementGeometry()`: the local Jacobian of a warp at the pointer is enough to press controls in an element drawn with no single matrix (Chromium 157).

## On the phone

2026-12-22, Android Chrome 161, 3x: 0.3 ms of script a frame over 171 frames, 13 operations, float target available. Paint rate not reported.
