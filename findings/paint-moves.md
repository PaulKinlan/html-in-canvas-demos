# View transitions in wet paint (`/paint-moves/`)

Added 2026-12-25. A layout change inside `element.startViewTransition()`. The browser runs the names, timing and delays, and a shader pours each button from its old box to its new one.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a view transition drive a shader? | Yes. The groups animate a registered `--went`, read with `getComputedStyle(el, '::view-transition-group(p1)')` |
| Can the canvas be the scope? | Not here. The hidden legend has a `clip-path`, and with one of those in the element everything else in it was left out of the picture until the end (`/crashes/#scoped-transition-clip-drops-content`) |
| Is that safe? | No. With the `clip-path` inside an `opacity`, `canvas.startViewTransition()` crashed the renderer every time (`/crashes/#scoped-transition-clip-in-effect`) |
| What works? | A scope next to the canvas, with one empty named box for each colour |
| How fast is it? | 6 frames a second at scale 3 while moving |
| Does the page rest? | Yes, once the smear's dry, within about 5 seconds of the last move |

## Facts for the index

- `canvas.startViewTransition()` with a `clip-path` in a drawable child: other content goes missing if there is a named element in the canvas, and the renderer crashes if the `clip-path` is inside an opacity, filter or blend mode (159, 161 and 162, measured). Running the transition on an element outside the canvas avoids both.

## Not verified

- Speed on a phone. The page sends `paint-moves-perf` after 2.5 seconds.

## Open ideas

- The same trick with a page navigation.
