# Two-thumb range from two native inputs (`/range-group/`)

Measured in headless Chrome Canary `161.0.8207.0` (`2026-12-08`) at `412x915` (DPR `2.625`) and `1280x900` (DPR `1`). Credit: Open UI [`<rangegroup>` explainer](https://open-ui.org/components/enhanced-range-input.explainer/) and [PR #1553](https://github.com/openui/open-ui/pull/1553) by anaskim (logged in `docs/ui-watch/2026-12-07.md` and `docs/ui-watch/2026-12-08.md`).

The question: can one 2D `<canvas layoutsubtree>` draw two native `<input type="range">` controls onto one straight, wavy or ring track with a lit span between them, and route overlapping hits to the nearer thumb by drawing that input last?

Mostly yes, with two clear limits on pointer input. The `<fieldset>` inside the canvas holds Open UI's fallback markup: two labelled `<input type="range">` controls with transparent runnable tracks and styled 26 px thumbs, two live `<output>` badges, three track-shape radios (`Straight`, `Wavy`, `Ring`) and two buttons. The 2D context paints the custom track and active span between the low and high values, then draws every drawable child with five-argument `drawElementImage(el, x, y, w, h)` in CSS pixels. On hover, the page compares the pointer to both thumb centres (breaking ties on a 50/50 collision by side) and draws the nearer `<input>` last so its hit box sits on top. That routes hovered mouse presses natively, while a blind first tap (such as touch with no hover) still lands on whichever input was drawn last unless script redirects `pointerdown`. In wavy mode, shifting each input vertically to its thumb's wave height keeps horizontal native dragging working; in ring mode, native hit boxes stay horizontal strips, so a capture-phase polar pointer handler maps `atan2()` around the centre to the nearer input while the thumbs and arrow keys stay native.

| Check | Result (`412x915` DPR `2.625`) | Result (`1280x900` DPR `1`) |
| --- | --- | --- |
| DPR buffer and budget | Pass: `924x1150` for `352x438` CSS px (`1.06 MP`, `4.1 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=0px` | Pass: `518x438` for `518x438` CSS px (`0.23 MP`, `0.9 MB`), `lost=0`, `openSnapshots=0`, `wrongDraw=0`, `overflow=0px` |
| Active span pixels (`25` to `75`) | Pass: Straight `3584` accent px in `[25..75]`, `0` outside `[0..25)`; Wavy `3904` px `>10 px` off centreline; Ring `3668` px on upper arc | Pass: Straight `986` accent px in `[25..75]`, `0` outside `[0..25)`; Wavy `908` px `>10 px` off centreline; Ring `545` px on upper arc |
| Straight draw-order hit routing | Pass: low-last hit `<input#f-low>` at low & mid; high-last hit `<input#f-high>` at high & mid; 50/50 collision left=`<input#f-low>`, right=`<input#f-high>` | Pass: identical fixture results; live mouse hover + drag moved low `25 -> 15` (`#rg-low`) and high `75 -> 88` (`#rg-high`) |
| Blind first tap (no hover) | Pass (limit confirmed): with `#f-high` drawn last, a direct hit at low's thumb `(107, 64)` returned `<input#f-high>` | Pass (limit confirmed): returned `<input#f-high>` |
| Wavy vertical hit band | Pass: crest (`-22 px`) hit `<input#f-low>`; trough (`+22 px`) hit `<input#f-high>`; crest `48 px` above trough (`> 44 px` height) returned `<input#f-low>`, not `#f-high` | Pass: identical fixture results |
| Ring polar pointer fallback | Pass: opposite arc native hit returned `<canvas>` (missed `#f-low`); polar mapper `[0, 25, 50, 75, 100]` `maxErr=0`; live ring tap at `85%` set `high=85%` | Pass: identical fixture results, `maxErr=0`, live ring tap set `high=85%` |
| Bottom control hit alignment | Pass: card `438px` vs canvas `438px` (`rectDiff=0.00px`); radios `dy=-0.07px`, buttons `dy=-0.08px`, all `hit=true`, `maxDy=0.08px` | Pass: card `438px` vs canvas `438px` (`rectDiff=0.00px`); all 5 controls `hit=true`, `maxDy=0.00px` |
| Reduced-motion determinism | Pass: `morph=1` immediately on shape switch; `0` of `4250400` bytes differ across two paints | Pass: `morph=1` immediately; `0` of `907536` bytes differ across two paints |
| Still drawn smoke check | Pass: `range-group canvas 100.0%` ink drawn | Pass: `range-group canvas 100.0%` ink drawn |

## Things that bit

- My first toolbar pill above the stage read `25 to 75 (span 50) · top: high`. At `412px` wide that wrapped onto a second line, and the moment hover swapped `high` to `low` (one character shorter) the pill jumped back onto the first line and shifted the whole canvas up by `36.4px` under the cursor, causing the mouse drag probe to miss the track. Shortening the pill to `25–75 · span 50` with `justify-content: space-between` kept the toolbar on one line and fixed the shift; after that, live mouse hover + drag moved low from `25` to `15` and high from `75` to `88` on both viewports.
- In canvas mode, placing `#rg-low-out` in the same flex row as `#rg-low` caused Flexbox to shrink `#rg-low` from `284px` down to `~266px` at `412px` width. Taking `.rg-out` out of normal flex flow in canvas mode and setting `flex: none` on `.rg-range` kept `lowInput.offsetWidth === trackW` (`284px` on mobile, `450px` on desktop) while preserving the side-by-side flex row in `.is-plain` fallback.
- Calling `canvas.setPointerCapture(e.pointerId)` without a `try/catch` threw `NotFoundError` when a live check dispatched a synthetic `PointerEvent`, which aborted the ring tap handler before updating `highInput.value`. Wrapping `setPointerCapture` in `try/catch` let both real OS pointers and synthetic events work.
- `window.__gfx.memory()` returns an object (`{ bytes, canvases, largest, removed }`) and `window.__gfx.lost` is an array (`[]`), not plain numbers. Reading `.bytes` and `.length` gave the real `4.1 MB` mobile and `0.9 MB` desktop estimates.
- On the first mobile ring screenshot, a radial badge offset of `32px` let the `25%` and `75%` `<output>` pills touch the outer thumb rings. Increasing the radial offset to `44px` horizontally and `34px` vertically separated them cleanly.

## Not verified

- Real finger touch dragging, the touch `pointerdown` redirect when tapping the non-top thumb, and screen reader announcements on Chrome 159 for Android. Only headless Chrome Canary `161.0.8207.0` with mouse and synthetic pointer events was run.
- Keyboard navigation with TalkBack or VoiceOver across the `<fieldset>` inside `<canvas layoutsubtree>`.
- The automated scroll jank harness (`npm run check:jank` needs Playwright) and the `.motion-warn` banner in `shared/learn.js` (which mounts once `npm run build` registers `/range-group/` in `public/shared/pages.js`).
- Plain-HTML fallback in a browser without `drawElementImage()` (the CSS `.is-plain` path is wired, not captured in a non-API browser).

## For the index

Chrome Canary `161.0.8207.0` (`2026-12-08`), forms and 2D hit routing: two native `<input type="range">` controls in Open UI `<rangegroup>` fallback markup share one straight, wavy or ring track in a `924x1150` (`1.06 MP`, `4.1 MB`) 2D `<canvas layoutsubtree>`. Drawing the nearer input last routes hovered clicks and 50/50 collisions to the right thumb (`elementFromPoint()` swaps cleanly; live drags moved `25 -> 15` and `75 -> 88`), while a blind first tap without hover still lands on whichever input was drawn last. Wavy mode keeps native horizontal drags at each thumb's wave height; ring mode needs a polar pointer fallback (`maxErr=0` across 5 angles) because native hit boxes remain horizontal strips. All 9 checks pass with bottom controls aligned to `0.08px` at DPR `2.625` (`0.00px` at DPR `1`).
