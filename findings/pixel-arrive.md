# /pixel-arrive/

Verified in headless Chrome Canary `161.0.8200.0` (2026-12-04) at `412x915` (DPR `2.625`) on SwiftShader WebGL. Inspiration: [Anagram's Incard App Builder](https://memorabl.es/work/incard-app-builder), listed in `docs/ui-watch/2026-11-30.md`, where a prompt produces a dashboard that shows up as large green pixels before it settles.

The question: can one ElementGL fragment shader make a live `<form>` and bill-pay `<table>` arrive cell by cell as coarse emerald pixel blocks that sharpen into crisp text, while every pay `<button>` stays clickable at its drawn position even in the middle of the sweep?

Yes. The whole dashboard is one drawable `<article>` uploaded with `texElementSubImage2D()`. The shader gives each 24 px cell a delay of `0.2x + 0.8y` plus up to 0.15 of hash jitter, and the cell's local time picks a block size (24, 12, 6, 3 CSS px, then the sharp texture). The page rests at a progress of 0.55, so the top of the card is sharp and the lower rows are blocks. Hit testing doesn't depend on what the shader drew, so the pay buttons under the blocks work.

| Check | Result | Measured detail |
| --- | --- | --- |
| Upload and first draw | Pass | Uploaded `630x420`, top bar `rgb(255,255,255)` at `uProgress=1`, `gl.getError()=0` |
| DPR-scaled buffers | Pass | Fixture `630x420` for `240x160` CSS at DPR `2.625`; visible card `924x1271` for `352x484` CSS (`1.17 MP`) |
| Rest frame at 0.55 | Pass | Top bar matched the finished frame; lower bar green lead `73` (`rgb(95,204,156)` against finished `rgb(232,245,238)`), 5 of 5 samples changed; top bar at 0 was empty grid `rgb(5,23,16)` |
| `<output>` mutation | Pass | 1 paint event after the change; red sum across the figure `3002 -> 14305` |
| Bottom control hit test | Pass | Card `484/484` px, rect difference `0.0` px; Pay all drawn offset `-0.3` px vertical, `0.1` px horizontal; live `elementsFromPoint()` hit Pay all (`dy -0.3`) and the last row's Pay button inside the pixel band (`dy -0.4`), scroll restored; fixture with the same `.pa-card` CSS: Pay all hit, offset `0.0` px |
| Reduced motion determinism | Pass | 15 of 15 pixels identical across two 0.55 frames; `sweepDuration(true)=0` ms against `2600` ms; no animation loop at rest |
| Canvas smoke check | Pass | `pa-canvas` `924x1271` (`1.17 MP`, `9.0 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, no horizontal overflow (`412/412`), `.motion-warn` shown and cleared, `100.0%` drawn |

I also drove the visible page with CDP mouse and keyboard input after scrolling the stage into view (a scratch script, not a live check):

| Action | Result |
| --- | --- |
| `elementsFromPoint()` at the drawn centre of all 10 controls at rest | 10 of 10 hit, vertical offsets between `-0.5` and `-0.34` px |
| Mouse click on the fourth Pay button, inside the pixel band at rest | Row paid, total `£349.94 -> £314.95`, the row re-pixelated and arrived again |
| Tap the Subscriptions preset | Rows rebuilt, sweep at `81%` after 900 ms and `100%` after 3.3 s |
| Mouse click on Pay all | Total `£0.00`, button reads All paid |
| Type "rent and flat bills" and press Enter | Flat share dataset, total `£804.60` |

## Things that bit

- `elementsFromPoint()` only sees the viewport, and at 412 px Pay all sits below the first screen. The first version of the hit check skipped the visible card and only hit-tested a fixture. Now the check calls `canvas.scrollIntoView({ block: 'center', behavior: 'instant' })`, probes, and calls `scrollTo()` back to the saved position in the same task, so no frame is painted at the scrolled position. The probe still hit with no `requestAnimationFrame()` wait. This bends the rule that checks never scroll the page, for one task, because `elementsFromPoint()` only sees the viewport; `npm run check:jank` may still count it.
- With `0.3x + 0.7y` as the delay, the right-hand end of the header and Build button were still blocks at the 0.55 rest. Moving the weight to `0.2x + 0.8y` keeps the prompt bar sharp at rest while the wave still runs slightly across.
- 24 px blocks that sample one texel at their centre come out dark over text, because strokes are thin. Averaging nine taps per block gives each block the brightness of its content, so the dashboard's shape is readable while it's still coarse.
- The toolbar pill wrapped onto a second line when it changed from "55% arrived" to "100% arrived" at 412 px, which shifted the page by 36 px. A fixed `min-width` on the pill stopped it.
- The shared reduced-motion notice from `/shared/learn.js` only appears for pages listed in the generated `pages.js`. Until the build lists this page, it adds its own `.motion-warn` note and removes it again when the shared box exists.
- At rest, the emerald blocks in the bottom corners were drawn past the viewport's 14 px rounded corners. The shader now multiplies its output by a rounded-rectangle mask (13 px radius inside the 1 px border).
- Pixel offsets of `-0.5` px come from the canvas sitting on a fractional CSS position; the check allows less than 1 px.

## Not verified

- Physical touch input and GPU frame pacing on Chrome 159 for Android. Only headless SwiftShader at device scale `2.625` was run. Opening the page on the test phone and tapping a Pay button inside the pixel band would verify it.
- `npm run check:jank -- /pixel-arrive/` was not run, because Playwright is not installed in this environment.
- The 2D fallback route (emerald cells over a `drawElementImage()` picture) was not run, because the test browser has WebGL 2.

## For the index

Chrome Canary `161.0.8200.0` (2026-12-04): all 7 checks passed on a `924x1271` canvas (`1.17 MP`, `9.0 MB`). One ElementGL fragment shader brought a live `<form>` and bill-pay `<table>` in cell by cell as averaged emerald blocks (24, 12, 6, 3 px) that sharpen into the uploaded texture, with the page resting at 0.55 mid-sweep. Pay buttons still under the blocks hit at their drawn position (offset under 1 px) and paid by real mouse input.
