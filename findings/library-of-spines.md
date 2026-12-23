# Library of spines (`/library-of-spines/`)

Idea 18 from the ambitious experiences list. Results measured in headless Chromium 159.0.8154 in the cloud container on 2026-12-23. Nothing here has been run on the phone yet.

## Questions and results

| Question | Result | How it was found |
|---|---|---|
| Can a still picture stand in for a page until the page has loaded, with no visible change when it takes over? | Yes. With the load held back 2.5 s, the open book showed the still. After the running page took over, 0 of 235,980 pixels differed (threshold 12 of 255), with the page scrolled 240 px down. | Playwright script, two screenshots, one page (`/keycaps/`), device scale 1 |
| Can the still be made with no readback? | Yes. The iframe's texture is attached to a framebuffer and copied with `copyTexImage2D()`. The last three books keep one. | Built, and used in the row above |
| Does taking the same book twice reload it? | No. 1 load for two openings in a row. | Playwright script, measured |
| Does filling the iframe add to the session history? | No, with `location.replace()`. `history.length` was 2 before and after 3 loads. | Playwright script, measured |
| Does input reach the page inside the drawn, perspective-scaled book? | Yes. A click on a text field at its drawn place (scale 1.049) focused it, and typed text went into it. The mouse wheel scrolled the page inside the book. | Playwright script, measured |
| Does moving the iframe's hit region reload it? | No. | Live check 2, measured |
| Is the shelf out of reach while a book is open? | The spines are `inert`. An inert drawn button isn't found by `elementFromPoint()`. | Live check 4, measured |
| Does it work from a keyboard? | Enter on a spine opened the book and moved focus to "Put it back". Escape put it back and focus went to the spine. | Playwright script, measured |

## Things that bit

- The first live checks crashed the tab. The fixture's promise resolved inside the `paint` event, the check ended in that microtask, and the harness removed the fixture's iframe there. Resolving from `setTimeout()` fixed it. This is the crash already listed for Chromium 157, and it still happens in 159.
- The book's page is nearer the camera than the canvas, so it's drawn about 5% bigger than the iframe. A test that worked out positions from the layout size missed the field.
- The two buttons under the book were first drawn with the paper shader and had a paper box behind them.
- Pages are loaded with `?autochecks=0` and their "run checks" button is hidden, because a page's check fixtures sit in a box with `opacity: .02`, which crashed Chromium 157 inside a drawn iframe.

## Not verified

- Touch scrolling and the on-screen keyboard inside the book on a phone, and the speed of the move (the page sends one `library-perf` report after 2.5 s of movement).
- Whether the still matches at the phone's device scale.
- A page that changes by itself (an animation) will differ from its still when it takes over.

## For the index

- Frames: one same-origin iframe can serve many pages, with a GPU copy of its last texture standing in while the next load runs. (Frames)
- Chromium bugs: removing an iframe in a microtask of `paint` still crashes the tab in 159.0.8154. (Bug 2)
