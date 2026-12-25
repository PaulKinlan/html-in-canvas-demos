# Quads of a drawn element (`/box-quads/`)

Measured in Chromium 159.0.8154.112 (headless shell, software rendering, 412 px wide, mouse through Playwright) on 2026-12-25, with `--enable-blink-features=CanvasDrawElement,GeometryUtils`, and again without `GeometryUtils`. Not yet run on Paul's phone.

The page comes from the weekly search for interface work (`docs/ui-watch/2026-12-14-weekly.md` and `2026-12-21.md`, "What I'd build next" item 2: quads of a drawn element, for the CSSOM View geometry utilities that Chrome Status lists for Chrome 161). It was built by the twice-weekly build run. The calls are not on by default in Chromium 159, but the `GeometryUtils` Blink feature turns them on (`--enable-experimental-web-platform-features` does too), so the question could be answered in the test browser before the phone has them.

| Question | Result | Notes |
|---|---|---|
| Are `getBoxQuads()` and `convert*FromNode()` in Chromium 159? | behind a flag | Not by default. `--enable-blink-features=GeometryUtils` adds them. `CSSOMViewGeometryUtils` and `GetBoxQuads` are not the names. |
| `getBoxQuads()` on an element before it is drawn | its layout box | Scratch page: 100 by 50 at its place in the canvas. |
| `getBoxQuads()` after a turned `drawElementImage()` | the drawn corners | Live check: within 0.6 px. The demo's ticket (turned, skewed and scaled) was 0.00 px off with the sliders where they start. |
| `getBoxQuads()` after `updateElementGeometry()` with a turned `canvasTransform` | follows it | Live check. |
| `getBoxQuads({ relativeTo: canvas })` | the drawn corners in the canvas's pixels | Scratch page: (300, 50) for a `canvasTransform` that translates by (300, 50). |
| `getBoundingClientRect()` after a turned draw | the box round the drawn corners | Live check. Works without `GeometryUtils`. |
| `document.convertPointFromNode(p, el)` | goes through the draw's matrix | Live check: the element's (100, 50) corner comes out where it was drawn. |
| `el.convertPointFromNode(p, document)` | goes back | Live check. The demo puts each punched hole at the result, and it lands under the pointer. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus 0, 4.5 MB in canvases, no reads, no WebGL. (The jank browser has no `GeometryUtils`, so it runs the fallback.) |
| `drawElementImage()` sizes at device scale 2.625 | right | `node tools/draw-size/audit.mjs /box-quads/`. |

## Things that bit

- The first press on the ticket at its left landed on the name label, which the page skips so that typing still works. A hole can't be punched through the input.

## Not verified

- Chrome 161 or 162 with the calls on by default, on Paul's phone. The first live check says whether they exist on the device that opens the page.
- A skewed or scaled `canvasTransform` in the checks (the demo's ticket is skewed and scaled, the checks only turn).

## For the index

- The CSSOM View geometry utilities see a drawn element where the canvas drew it: `getBoxQuads()` returns the drawn, turned corners and follows `updateElementGeometry()`, and `convertPointFromNode()` converts through the draw's matrix both ways (Chromium 159 with the `GeometryUtils` Blink feature). `getBoundingClientRect()` is the box round the drawn corners without the feature. This answers the friction entry `no-box-quads` for browsers that have the calls.
