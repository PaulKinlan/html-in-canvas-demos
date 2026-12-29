# A sign-in card that turns over (`/two-step-sign-in/`)

Measured in Chromium 159.0.8154.112 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard through Playwright) on 2026-12-29. Not yet run on Paul's phone.

The page comes from the weekly form controls research (`docs/form-controls-research.md`, "Ideas this points at, not built yet": a two-step sign-in, email then password, that a password manager still follows). It was built by the twice-weekly build run.

| Question | Result | Notes |
|---|---|---|
| Does an `inert` fieldset still send its inputs' values? | yes | Live check, and the demo sent the username from the inert first step. |
| Can an input in an `inert` fieldset take focus? | no | Live check. |
| Does a form drawn squashed across (`scale(0.3, 1)`) take a press where it is drawn? | yes | Live check: inside the squashed box hits the input, 60 px left of the middle does not. |
| Next, Enter, Back | work | Next turned the card in 0.6 s and focused the password field with `preventScroll`. Back focused the email field. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus 0, 3.9 MB in canvases, no reads, no WebGL. |
| `drawElementImage()` sizes at device scale 2.625 | right | `node tools/draw-size/audit.mjs /two-step-sign-in/`. |

## Not verified

- Whether a password manager saves and fills the pair across the two steps. Headless Chromium has none. The page keeps both fields in one form, with `autocomplete="username"` and `current-password` and a hidden copy of the username next to the password, which is the usual advice for split sign-in forms.

## For the index

- An `inert` fieldset keeps its values in `FormData` and can't be focused, which suits a step that is drawn hidden (Chromium 159).
