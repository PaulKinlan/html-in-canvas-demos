# Native UI backlog

These are twelve interface effects from native platforms (iOS, Android, Windows, Flutter, Telegram) that I think HTML-in-canvas can rebuild with real HTML elements, ranked in the order I plan to build them. The shortlist came from the 4 December 2026 research pass. Weekly reports live alongside it ([2026-12-04.md](2026-12-04.md)), and [README.md](README.md) has the rules and verdict labels.

Before ranking I checked each slug against `public/` (none exist yet) and grepped `docs/` and `findings/` (none are logged). Every source URL returned 200 with the right page title. I left out ideas that existing pages already cover: liquid glass, Kyant Backdrop and Haze (`/liquid-glass/`, `/progressive-blur/`), head-coupled parallax (`/vision-portal/`), window proximity (`/multi-window/`), condensation and rain (`/glass-controls/`) and Telegram's dust delete (`/vanish-input/`).

Nothing here is measured. Each verdict is inferred from descriptions and source code, and counts only once a page is built and checked in Chrome.

## Contents

- [P1: build next](#p1-build-next)
- [P2: second wave](#p2-second-wave)
- [P3: later or hardware-dependent](#p3-later-or-hardware-dependent)

## P1: build next

### 1. Hidden-text dust, `/spoiler-dust/`

- **Sources:** Telegram's hidden-text effect ([Telegram blog](https://telegram.org/blog/reactions-spoilers-translations)) and the native emitter method with iOS `CAEmitterLayer` ([Artem Novichkov](https://artemnovichkov.com/blog/spoiler-view)).
- **Why it needs canvas:** the particles have to come from the glyph alpha of live text, and a tap dissolves them outwards from the touch point. CSS can't sample text pixels, so existing web versions paint noise over a box.
- **Elements:** a `<p>` with `<span data-spoiler>` ranges, a `<textarea>` composer and a Hide toggle `<button>`.
- **Route:** ElementGL. Draw with `drawElementImage` into an alpha mask, cut it down with `Range.getClientRects()`, then run WebGL 2 instanced particles through transform feedback. The text stays selectable and readable by screen readers.
- **Platforms:** desktop and mobile.

### 2. Live-sticker effects on any element, `/puffy-sticker/`

- **Source:** iOS 17 Live Sticker effects (Outline, Comic, Puffy, Shiny), [apple.com](https://www.apple.com/newsroom/2023/06/ios-17-makes-iphone-more-personal-and-intuitive/).
- **Why it needs canvas:** Puffy inflates a shape from its own outline. That needs a distance field from the element's alpha, turned into height and normals and then lit. CSS has no path from an element's alpha to a surface normal.
- **Elements:** a `<button>`, a `<label>` chip, an `<img>` cutout and an `<h2>`, with the effect picked by radios.
- **Route:** ElementGL. Jump-flood SDF, then height and Phong shading, a halftone pass for Comic and a tilt-driven holo pass for Shiny. The controls keep working.
- **Platforms:** desktop and mobile. Mobile tilts with `DeviceOrientation`.

### 3. Circle to Search, `/circle-search/`

- **Source:** Android Circle to Search, [blog.google](https://blog.google/products/search/google-circle-to-search-android/).
- **Why it needs canvas:** on Android it is an OS overlay that freezes the screen pixels. You scribble a loop, the region shimmers and the rest dims.
- **Elements:** any long page (`<article>`, `<table>`, `<img>`), with a bottom-sheet `<dialog>` for results.
- **Route:** 2D or WebGL overlay on a live snapshot. Draw a lasso path, then call `caretPositionFromPoint` and `elementsFromPoint` inside the polygon. That returns real text and links instead of OCR output, which is better than the native version.
- **Platforms:** desktop and mobile.

### 4. Finger shadows, `/finger-shadow/`

- **Sources:** Romain Guy, "Finger Shadows in Compose", [romainguy.dev](https://www.romainguy.dev/posts/2025/finger-shadows/) and [github.com](https://github.com/romainguy/shadow-pointer).
- **Native technique:** a Jetpack Compose AGSL `RuntimeShader` that models the finger as a capsule and cone-traces soft shadows.
- **Why it needs canvas:** the shadow is computed per pixel, its hardness depends on contact, and it falls on content that has its own heights, so raised buttons interrupt it. A radial-gradient `<div>` can't do that.
- **Elements:** a control panel of `<button>`, `<input type="range">`, `<select>` and checkboxes.
- **Route:** ElementGL. Build a height map from element boxes and alpha, then cone-trace visibility. Pen or touch pressure, or the mouse wheel, sets the hover height.
- **Platforms:** desktop and mobile; best with a pen.

### 5. Per-word text effects, `/word-fx/`

- **Source:** iOS 18 Messages effects (Bloom, Ripple, Jitter, Explode, Nod and Shake) on chosen words, [apple.com](https://www.apple.com/newsroom/2024/06/ios-18-makes-iphone-more-personal-capable-and-intelligent-than-ever/).
- **Native API:** SwiftUI `TextRenderer`, which draws per line, run and glyph, [developer.apple.com](https://developer.apple.com/documentation/swiftui/textrenderer), and WWDC24 session 10151, [developer.apple.com](https://developer.apple.com/videos/play/wwdc2024/10151/).
- **Why it needs canvas:** per-glyph transforms inside an editable field without splitting it into spans, so IME, caret and selection keep working.
- **Elements:** a `contenteditable` composer, a `<select>` or radio group of effects, and sent bubbles in an `<ol>`.
- **Route:** 2D or ElementGL. Slice the drawn element by per-glyph `Range` rects and run an effect timeline.
- **How it differs from `/particles/` and `/selection-glyphs/`:** effects are attached to a range and stay with the sent message.
- **Platforms:** desktop and mobile.

## P2: second wave

### 6. Writing Tools rewrite glow, `/rewrite-glow/`

- **Source:** Apple Intelligence Writing Tools, [apple.com](https://www.apple.com/newsroom/2024/10/apple-intelligence-is-available-today-on-iphone-ipad-and-mac/).
- **Why it needs canvas:** the old text blurs and dissolves one line box at a time while an iridescent sweep crosses it and the new text resolves underneath. That needs two text states composited per line under a moving mask, and CSS can't cross-fade at the line level.
- **Elements:** a `<textarea>`, Rewrite, Concise and Friendly `<button>`s, and an Undo `<button>`.
- **Route:** ElementGL. Snapshot the old text with `captureElementImage`, then crossfade per line rect under a moving glow mask. It can call the Chrome built-in AI Rewriter or use canned text.
- **How it differs from `/siri-glow/`:** the glow runs over lines of text, where `/siri-glow/` lights a capsule.

### 7. Automatic skeletons, `/auto-skeleton/`

- **Source:** SwiftUI `.redacted(reason: .placeholder)`, which turns any view into a placeholder, [developer.apple.com](https://developer.apple.com/documentation/swiftui/view/redacted(reason:)).
- **Why it needs canvas:** the skeleton comes from the real layout, with glyph runs turned into bars and images into blocks. On the web, skeletons are hand-built copies of the layout.
- **Elements:** a `<table>`, an `<article>` card and a `<form>` with data streaming in.
- **Route:** 2D or ElementGL. Dilate glyph alpha and box line rects into bars, run a shimmer sweep, and un-redact each element as `fetch` chunks arrive.
- **How it differs from `/sheet-reveal/`:** it generalises the one-off skeleton on that page.

### 8. CD scrubber, `/disc-scrub/`

- **Source:** Daniel Kuntz, "SwiftUI + Swift.Shader CD", [gist.github.com](https://gist.github.com/dkun7944/e1e7e6bfed0362bc510c1766d5dc1428).
- **Native technique:** a SwiftUI Metal `[[stitchable]]` shader that draws iridescent streaks driven by acceleration.
- **Why it needs canvas:** angular diffraction streaks follow spin speed and tilt, over a label that is live DOM mapped into polar coordinates.
- **Elements:** an `<audio>`, an `<input type="range">` that you scrub by spinning, an editable title `<input>` and an `<ol>` track list printed on the disc.
- **Route:** ElementGL polar remap plus a diffraction shader, with hit-testing through the inverse polar transform.
- **How it differs from `/mech-controls/`:** that page only has record speed radios.
- **Platforms:** desktop and mobile.

### 9. Lift subject, `/lift-subject/`

- **Source:** iOS 16 and later, "Lift a subject from the photo background", [support.apple.com](https://support.apple.com/guide/iphone/lift-a-subject-from-the-photo-background-iphfe4809658/ios).
- **Why it needs canvas:** a long press runs a shimmer along the subject's alpha contour, then the cutout lifts and can be dragged into another app.
- **Elements:** an `<article>` with a `<figure><img>` (transparent PNG) and text cards, plus a `<textarea>` or drop zone that receives the cutout.
- **Route:** ElementGL contour shimmer from the alpha edges, then real HTML drag and drop with a canvas-made `setDragImage`, plus `navigator.vibrate` on Android.
- **Pairs with:** item 2, so a lifted subject can become a sticker.

## P3: later or hardware-dependent

### 10. Fluent Reveal on any markup, `/reveal-light/`

- **Source:** Windows Fluent Reveal highlight and border (UWP and WinUI `RevealBrush`), [learn.microsoft.com](https://learn.microsoft.com/en-us/uwp/api/windows.ui.xaml.media.revealbrush).
- **Why it needs canvas:** the cursor light catches the borders of nearby controls. On the web that needs extra markup on every element. Here the edges come from a Sobel pass on the drawn pixels, so it works on any unmodified `<table>`, `<details>` or `<select>`.
- **Route:** ElementGL with an edge pass and a light falloff.
- **Platforms:** desktop pointer first. On touch the light follows focus.

### 11. Gooey edge onboarding, `/gooey-edge/`

- **Source:** gskinner Flutter Vignettes, "Mindfulness Gooey Transition" (spring-tension path mask), [github.com](https://github.com/gskinnerTeam/flutter_vignettes/tree/master/vignettes/gooey_edge).
- **Why it needs canvas:** the spring-chain edge is only the start. The canvas part is the liquid rim refracting the incoming live step, with both steps hit-tested midway through a drag. `clip-path: path()` only gives a flat mask.
- **Elements:** a three-step `<form>` made of `<fieldset>`s.
- **Route:** ElementGL with an SDF rim, refraction and inverse-mapped hits.
- **Novelty:** medium.

### 12. Scribble in any field, `/scribble-input/`

- **Sources:** iPadOS Scribble, [support.apple.com](https://support.apple.com/guide/ipad/enter-text-with-scribble-ipad355ab2a7/ipados), and Apple Pencil hover, [developer.apple.com](https://developer.apple.com/news/?id=23ksaoks).
- **Web API:** Handwriting Recognition API, [wicg.github.io](https://wicg.github.io/handwriting-recognition/).
- **Why it needs canvas:** you handwrite over an `<input>` and the ink condenses into the typed glyphs. Scratching out deletes and circling selects.
- **Elements:** a `<form>` with text, email and number `<input>`s.
- **Route:** 2D. Capture the ink, then morph it into the `Range` rects of the inserted characters, using pen tilt and twist for the nib.
- **Caveat:** the Handwriting Recognition API is mainly on ChromeOS, so the page needs a fallback that recognises only digits or a small vocabulary.
- **Platforms:** desktop with a pen, or touch.
