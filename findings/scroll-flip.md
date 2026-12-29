# A scroll that flips a prop in a drawn list (`/scroll-flip/`)

Measured in Chromium 159.0.8154.112 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse wheel through Playwright) on 2026-12-29. Not yet run on Paul's phone.

The page comes from the weekly search for interface work (`docs/ui-watch/2026-12-28.md`, "What I'd build next" item 1, after Flop-a-Prop on Scroll by Adam Argyle). It was built by the twice-weekly build run. The page links to the original. The reel, the light and the copy are mine.

| Question | Result | Notes |
|---|---|---|
| Does a view timeline run for elements inside a scroller drawn by a canvas? | yes | Live check, and a scratch page with the same scroller drawn and plain side by side: the same cards had `--in-view: yep` before and after scrolling 260 px. |
| Does a custom property that no rule uses raise `paint`? | no | Live check. Same as `/css-uniforms/`. |
| Does a style query restyle, caused by a custom property, raise `paint`? | yes, one event | Live check. `changedElements` names the drawn scroller, not the card. |
| Can the scroller be drawn as 36 source-rectangle strips and still scroll? | yes | After the strips, one draw of the whole scroller at `globalAlpha = 0` puts its hit box back. Four wheel turns scrolled it 240 px and the page stayed still. |
| How many style reads does finding the flipped card take? | 12 a paint | 744 reads of `--in-view` in 62 paints, all in paint handlers. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus 0, 5.4 MB in canvases, no reads, no WebGL. |
| `drawElementImage()` sizes at device scale 2.625 | right | `node tools/draw-size/audit.mjs /scroll-flip/`. |

## Things that bit

- With `animation-fill-mode: both` every card keeps `--in-view: yep` outside the range, so every card looked flipped. The animation needs no fill.
- The site's stylesheet gives `<article>` a white card background. `all: unset` on the cards.
- A live check that flips a card that was already flipped sees no paint. The check picks a card that isn't flipped.

## Not verified

- Scrolling the reel with a finger on a phone, and the paint rate there.

## Open ideas

- `animationstart` and `animationend` on the view timeline animation might say which card flipped without reading styles. Not tried.

## For the index

- Scroll-driven animations on a view timeline run inside a scroller drawn by a canvas. A custom property change raises no `paint`, but a style query restyle it causes does, with the drawn ancestor in `changedElements` (Chromium 159).
