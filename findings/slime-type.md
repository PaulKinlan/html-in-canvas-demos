# A form in a dish of slime mould (`/slime-type/`)

Added 2026-12-23. Five text fields are food for a simulated slime mould (Physarum). 36,864 cells in a texture leave trails that become a network joining the fields.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-23, 412 px wide.

| Question | Result |
|---|---|
| Can the slime find the fields with no list of them in script? | Yes. The shader that fades the trail adds to it wherever the form's texture has ink |
| Does it join all five? | Yes, on 3 starts of 3, measured by flood filling the trail 1,080 to 2,520 steps in |
| Does it follow a field that's dragged? | Yes. Home was moved 180 px down the dish and all five were joined at each of four counts, 0 to 720 steps later |
| Do the fields still work? | Yes: touch drag, typing, arrow keys to move, the range and the button. The page doesn't scroll during a drag |
| Does it stop? | Yes, 45 s after the last input. 0 frames drawn at rest. With reduced motion it's grown out of sight, 600 steps at the start and 240 after a change |

What the simulation needed, each measured the same way:

| Cells | Places joined |
|---|---|
| Never hungry | seen by eye only: a few thick veins, one place left out |
| A trail that gets weaker as the cell goes hungry | 4 of 5 in one run |
| The same, and all exploring for the first 150 to 260 steps | 4 or 5 of 5 on a start, 3 of 5 after a drag |
| The same, and a starving cell is born again on some ink | 5 of 5 every time |

## Found in the review of 2026-12-23

- `pow()` of a negative number is undefined in GLSL. The shaders squared signed distances with `pow(x, 2.0)`. With a `pow()` that returns NaN for a negative base (what a GPU is allowed to do), the dish was black. They multiply now, and the same test draws the picture correctly (headless Chromium 159, 2026-12-23). I haven't seen a phone do it.

## Facts for the index

- A shader can pick a random point of an element's ink by testing one random spot per step for each particle. No readback and no list.

## Not verified

- Touch on a phone, beyond opening the page. The speed is known: 56 paints a second on my phone (Chrome 161, Android, 2026-12-23).

## Open ideas

- Light: real slime mould keeps away from it, so a torch could cut a vein.
