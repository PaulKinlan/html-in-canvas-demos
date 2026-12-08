# Automatic skeletons (`/auto-skeleton/`)

Measured in headless Chrome Canary `161.0.8207.0` (2026-12-08) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`) on SwiftShader WebGL. Credit: SwiftUI's `.redacted(reason: .placeholder)` modifier ([developer.apple.com](https://developer.apple.com/documentation/swiftui/view/redacted(reason:))), tracked in `docs/ui-watch/native-ui-backlog.md` (P2, item 7).

The question: can one ElementGL WebGL 2 fragment shader turn a live `<article>`, `<table>` and `<form>` into shimmering placeholder skeleton bars from `uTex.a` and `Range.getClientRects()` with no fake skeleton DOM, then cross-fade each section as `ReadableStream` chunks arrive?

Yes. The `<article>` profile card, metrics `<table>` and interactive `<form>` sit inside one drawable container with transparent CSS backgrounds, while the fragment shader paints the section cards, avatar circle, tag pill, table header tint, input frame and button surfaces from their layout boxes (`offsetLeft`/`offsetTop`). That leaves `uTex.a` inside text runs as pure glyph coverage. Each frame a `TreeWalker` reads per-line rectangles from `Range.getClientRects()` across all three sections, adds the avatar badge as a circular block, and adds the `<input>`'s padded content box directly (since `<input>` is a replaced element whose value text has no light-DOM text nodes, though Blink still paints its glyphs into `uTex`). Inside redacted rects, the shader hides real glyph pixels, samples `uTex.a` across three vertical heights and 13 horizontal offsets scaled to a semicircular capsule cap, merges nearby glyphs into rounded placeholder bars, and sweeps a diagonal metallic shimmer across them. A real `ReadableStream` yields three chunks in sequence, updating the live DOM, clearing `aria-busy` on each section, and tweening its reveal uniform from 0 to 1.

## Measured checks (`412x915`, DPR `2.625`)

| Check | Result | Measured detail |
| --- | --- | --- |
| Texture upload | Pass | Fixture with `<article>`, `<table>` and `<form>` uploaded `684x394`, `gl.getError()=0` |
| DPR-scaled buffer | Pass | `931x1197` for `354.7x456.0` CSS px at DPR `2.625` (`1.11 MP`, `8.9 MB`); texture `932x1197` |
| Glyph-alpha skeleton bars | Pass | 30 px red word (`81.5x35.4 px`) in `220x37.4 px` rect. Redacted: `9219` skeleton px on word, `0` on blank `119.5 px`, `0` red glyph px. Revealed: `6194` red glyph px, `0` skeleton px |
| Diagonal metallic shimmer | Pass | Mean bar luminance `72.4` at `uClock=0` -> `133.3` at `uClock=0.72` (`+60.9`, `8710 px`); blank region delta `0.00` |
| `ReadableStream` chunk reveal | Pass | Chunks landed `[profile, metrics, form]`, `aria-busy=[false, false, false]`, `reveal=[1.00, 1.00, 1.00]`, measured `24` rects across `9` panels |
| Bottom control hit testing | Pass | Card `456px` vs canvas `456px` (`rect diff 0.00`); input `hit=true dy=-0.43px`, Send `hit=true dy=-0.43px`, Ping `hit=true dy=-0.43px`, click worked, scroll restored |
| Reduced-motion determinism | Pass | `0` of `556920` bytes differ across two frames at `uClock=0`; `8783` skeleton pixels; `.motion-warn` shown and cleared |
| Canvas smoke check | Pass | `as-canvas` `931x1197` (`1.11 MP`, `8.92 MB`), `active=1`, `peak=2`, `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `timedReadback=false`, overflow `0` (`412/412`), `100.0%` drawn |

At `1280x900` (DPR `1`), all 8 checks passed with zero JS or console errors on a `540x456` canvas (`0.25 MP`, `1.97 MB`), `1294` skeleton px vs `0` on blank (`889` red glyph px revealed), `+57.2` shimmer luminance lift, `22` rects across `9` panels, and `-0.47px` vertical hit offset across the input and both bottom buttons.

## Things that bit

- A 1 px CSS border on `.as-viewport` gave the canvas a fractional CSS height (`490.48 px`) at DPR `2.625`, so `ResizeObserver`'s `contentBoxSize` rounded the backing store to `1288 px` while integer `clientHeight * 2.625` gave `1286 px`, leaving a `0.48 px` card-vs-canvas rect diff. Switching the viewport outline to `box-shadow: 0 0 0 1px` made the canvas height an exact integer (`456.0 px`) and dropped the rect diff to `0.00 px`.
- `<input>` elements don't expose light-DOM text nodes to `TreeWalker` or `Range.getClientRects()`, so walking text nodes alone skipped the input's typed text. Passing each `<input>`'s padded inner rect directly let the shader read its value glyphs from `uTex.a` and draw a bar that stops right where the typed text ends.
- A horizontal glyph bridge of `2.5 px` left tiny 1 px pinches between words in the 12 px monospace status line (`Ready · 0 notes sent`) where spaces are wider than in proportional text. Widening the bridge to `3.6 px` merged monospace word gaps cleanly while still keeping `0` skeleton pixels in the blank `119.5 px` part of the widened test rect.
- `offsetTop` is rounded to integer CSS pixels while `getBoundingClientRect().top` keeps sub-pixel line heights, which explains the `-0.43 px` / `-0.47 px` residual difference on the bottom form controls even when `rect diff` is `0.00 px`. Every control still hit-tests at its drawn centre within 1 px.

## Not verified

- Physical touch, on-screen keyboard editing inside the revealed `<input>`, and TalkBack announcements for `aria-busy` transitions on Chrome 159 for Android. Only headless SwiftShader WebGL in Chrome Canary `161.0.8207.0` on macOS was run.
- Hardware GPU frame pacing during the shimmer loop and cross-fade.
- The 2D `drawElementImage()` fallback (draws rounded shimmer pills over measured line boxes when WebGL 2 `texElementSubImage2D()` is absent) and the plain-HTML `.is-plain` fallback in a browser without `CanvasDrawElement`.
- Automated scroll jank budget (`npm run check:jank` needs Playwright).

## For the index

Chrome Canary `161.0.8207.0` (2026-12-08), primitives and WebGL: automatic placeholder skeletons synthesised directly from live `<article>`, `<table>` and `<form>` markup using one `ElementGL` shader (`uTex.a` glyph dilation inside `Range.getClientRects()` boxes plus padded `<input>` boxes) with no duplicate skeleton DOM. All 8 live checks pass at `412x915` DPR `2.625` (`931x1197`, `1.11 MP`, `8.92 MB`) and `1280x900` (`540x456`, `0.25 MP`, `1.97 MB`): `9219` skeleton px on the glyph run and `0` on `119.5 px` of blank rect space, `0` leaked glyphs, `+60.9` diagonal shimmer luminance lift, sequential `ReadableStream` reveal clearing `aria-busy`, and bottom form controls hit-tested at `-0.43 px` vertical offset.
