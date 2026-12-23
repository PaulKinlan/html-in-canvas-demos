# A black hole in front of a form (`/black-hole/`)

Added 2026-12-23. A live form is the sky behind a black hole. Each pixel follows a light ray past the hole (Schwarzschild, no spin) to the form's texture. A button makes the form fall in.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Is the bending right? | Yes. A ray passing at 100 radii turned by 0.0203; the first-order answer is 0.0200. The last ray to escape passed at 2.588 radii; the exact edge is 2.598. Both are worked out in plain script with the shader's rule and smaller steps |
| Can the hole be dragged by touch? | Yes. The page doesn't scroll when the drag starts on the hole |
| Does the form still work? | Yes: typing, the range and the button. The controls are drawn unbent, below the hole |
| Does it stop? | Yes, 24 s after the last input. 0 frames drawn at rest. With reduced motion the form is either there or gone |

## Found in the review of 2026-12-23

- With the hole dragged as low as it goes, taps on the Mass slider near it did nothing: the page cancelled every touch within 80 px of the hole, controls included. Reproduced and fixed with simulated touch in headless Chromium 159 (2026-12-23).

## Facts for the index

- For a form that's pulled apart, look up where each point came from (radius squared plus a constant, and a turn that's larger near the middle). The area is kept, so letters turn into streams with no particles.

## Not verified

- Touch on a phone, beyond opening the page. The speed is known: 59 paints a second on my phone (Chrome 161, Android, 2026-12-23).
- The words are drawn up to a few tens of pixels from their hit boxes when the hole is near them and heavy. The hole moves down when they get focus.
