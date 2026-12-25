# View transitions in wet paint (`/paint-moves/`)

Added 2026-12-25. A layout change inside `element.startViewTransition()`. The browser runs the names, timing and delays, and a shader pours each button from its old box to its new one.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a view transition drive a shader? | Yes. The groups animate a registered `--went`, read with `getComputedStyle(el, '::view-transition-group(p1)')` |
| Can the canvas be the scope? | Not here. During the transition the element's picture lost every button and line of text except the radio labels, wherever the names were: on the buttons, on empty boxes in them, or on empty boxes beside the drawable element |
| Is that safe? | No. With `opacity: 0.999` on two children of the drawable element, `canvas.startViewTransition()` crashed the renderer 3 times out of 3 |
| What works? | A scope next to the canvas, with one empty named box for each colour |
| How fast is it? | 6 frames a second at scale 3 while moving |
| Does the page rest? | Yes, once the smear's dry, within about 5 seconds of the last move |

## Facts for the index

- `canvas.startViewTransition()` can leave content out of the picture of a drawable child until it's finished, and crashed the renderer when parts of that child had an opacity (C157, measured). Running the transition on an element outside the canvas avoids both.
- For `/crashes/`: a drawable canvas as the scope, `view-transition-name: none`, named empty boxes in the canvas, `opacity: 0.999` on two absolutely placed parts of the drawable child.

## Not verified

- Speed on a phone. The page sends `paint-moves-perf` after 2.5 seconds.
- Whether the crash and the missing content happen in newer versions of Chrome.

## Open ideas

- The same trick with a page navigation.
