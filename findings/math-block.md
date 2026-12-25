# A formula on the block of wood it describes (`/math-block/`)

Added 2026-12-25. A MathML formula with draggable numbers, on the side of a plywood block that is cut to its shape.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can MathML hold controls? | Yes. A `role="slider"` element inside `<mtext>` took focus, keys and a touch drag |
| Can you press it on a 3D block? | Yes. A drag on a number changed it with the block at its starting angle and again after it had been turned. A live check compares the matrix with the camera at 24 angles |
| Do the arrow keys work? | Yes. PageUp moved a number by 0.5 |
| How fast is it? | About 5 frames a second at scale 3 while a number changes |
| Does the page rest? | Yes. 0 frames drawn at rest |
| With reduced motion? | Shapes and turns jump to where they end up |

## Facts for the index

- HTML in `<mtext>` is laid out with the formula and can be used in a canvas.
- One camera function can give both the shader's rays and the hit box's perspective matrix.

## Not verified

- Speed on a phone. The page sends `math-block-perf` after 2.5 seconds.
- How a screen reader reads a slider inside MathML.

## Open ideas

- Type your own formula.
- Download the shape as an STL file and print it.
