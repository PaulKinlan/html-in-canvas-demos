# A form in front of a lighthouse (`/fog-light/`)

Added 2026-12-23. A live form hangs in fog between a lighthouse and the viewer, and its letters cast shadows through the fog.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can an element cast shadows through a volume? | Yes. Forty points along each line of sight each make one read of the element's texture, where the line back to the lamp crosses it. A flat occluder needs no march of its own |
| Do the hit boxes need help? | No. The form is the plane the camera's rays are built from, so it's drawn where layout put it |
| Does the form work by touch? | Yes: a sideways drag points the beam and doesn't scroll the page. Typing, the range and the button work |
| Does it stop? | Yes, 40 s after the last input. 0 frames drawn at rest. With reduced motion the lamp doesn't turn |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), a brown block stood to the left of the lighthouse. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.
- With reduced motion the beam jumped back to where it started two frames after you pointed it. It stays where you put it now.

## Facts for the index

- An element's texture is a cheap occluder: one read per point in space, whatever the element looks like.

## Not verified

- Speed on a phone since the fog was made coarser. It drew 35 paints a second on my phone before that (Chrome 161, Android, 2026-12-23), with fog at 1 pixel per CSS pixel. It's 0.7 now.

## Open ideas

- Two forms at different depths, so that one throws its shadow on the other.
