# Glass numbers on a missing page (`/glass-digits/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is 404 Page with Liquid Glass Numbers by David Bagdasaryan, featured on Memorables on 18 December 2026. His refracts a portrait in Framer. The page behind mine is HTML. The code is mine.

| Question | Result | Notes |
|---|---|---|
| With no drawing, which overlapping element takes a press? | the one whose `updateElementGeometry()` was called last | Live check. Calling it again for the link after the button gave the link the overlap. |
| A rotated `canvasTransform` | a rotated hit box | Live check. |
| `geometryUnit()` from `lib/surface.js` | puts the measured element on top | It measures by placing the element. The page places the digits again after each new measurement. |
| Glass from a glyph's alpha | usable | 21 samples for the thickness, 4 more thickness reads for the slope. |
| Drag in the test browser | works | A digit dragged over the text bends it. |
| Keyboard | works | Arrow keys move the focused digit, Escape puts all three back. |
| No WebGL or no API | plain HTML |  |
| `npm run check:jank -- /glass-digits/` | passes | cls 0, scroll 0, focus moves 0, 1 WebGL context, 10.1 MB. |

## Things that bit

- The site's style gives a drawable canvas 12 px of padding, and `ElementGL` draws into the content box, so the article sat inset with a border of background. The page sets `padding: 0` on the stage.
- The first drag did nothing: the digits' hit boxes were set before `geometryUnit()` measured the article, which put the article on top. See the table.

## Not verified

- The glass on a phone at scale 2.625, where the glyph's alpha has more pixels and the edges should be smoother.
- Dragging by touch, with `touch-action: none` on each digit.

## For the index

- With WebGL, the order of `updateElementGeometry()` calls is the stacking order for input where hit boxes overlap (Chromium 157).
- `geometryUnit()` places the element it measures, so it changes that order.
