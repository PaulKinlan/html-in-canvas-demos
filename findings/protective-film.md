# Protective film button (`/protective-film/`)

Measured in headless Chrome Canary `161.0.8207.0` on `2026-12-08` at `412x915` (DPR `2.625`, touch emulation enabled) and `1280x900` (DPR `1`) on SwiftShader WebGL. Credit: Protective Film Button by ozkan ([X post](https://x.com/ozkanhancioglu/status/2129511665926361455), via [Memorables](https://memorabl.es/work/protective-film-button)), logged in `docs/ui-watch/2026-12-08.md`.

The question: can one `ElementGL` WebGL 2 canvas seal a live `<form>` under a cylindrical plastic-peel shader with Fresnel sheen, micro-bubbles and edge refraction, keeping the form `inert` while sealed and unlocking native clicks and keyboard focus once peeled past 75%?

Yes. Both the deployment `<form>` (`#pf-form`) and the transparent factory-print overlay (`#pf-film`) sit as direct `drawable` children of one `<canvas content="drawable" layoutsubtree>`, explicitly sized via `--card-w` and `--card-h` from the canvas bounding rect. One `ElementGL` WebGL 2 context uploads both textures with `texElementSubImage2D()` when DOM paints arrive and runs a single cylindrical curl fragment shader: cool PET tint and deterministic lensing micro-bubbles on the sealed side, chromatic refractive edge distortion through the curving ridge, a Fresnel specular streak plus mirrored printed markings on the curled back-face, and bare high-contrast controls behind a soft cast shadow once peeled. While peel progress is below 75%, `#pf-form` stays `inert` (`pointer-events: none`) so presses tug the film instead of firing Confirm deploy; crossing 75% flips `inert` to `#pf-film`, updates `updateElementGeometry()` with `geometryUnit()` and toggles `dataset.hitTick` so native clicks, inputs and keyboard focus land cleanly on the bottom controls.

## Measured results (`412x915` DPR `2.625` and `1280x900` DPR `1`)

| Check | `412x915` DPR `2.625` | `1280x900` DPR `1` |
| --- | --- | --- |
| Dual-layer `ElementGL` upload | Pass: `form 630x368`, `film 630x368`, `gl.getError()=0` | Pass: `form 240x140`, `film 240x140`, `gl.getError()=0` |
| DPR-scaled buffer (< 4 MP) | Pass: `927x1183` for `353.1x450.5` CSS px (`1.10 MP`, `8.37 MB`); form texture `927x1183` | Pass: `518x450` for `518.0x450.0` CSS px (`0.23 MP`, `1.78 MB`); form texture `518x450` |
| Peel shader pixel change | Pass: sealed vs bare `96.8%`, mid-curl vs sealed `70.6%`, mid-curl vs bare `67.2%`; Fresnel sheen px `7588 -> 14447`; sealed button blue lift `+35.9` | Pass: sealed vs bare `96.9%`, mid-curl vs sealed `70.9%`, mid-curl vs bare `67.2%`; Fresnel sheen px `1057 -> 2133`; sealed button blue lift `+35.1` |
| Sealed `inert` guard vs unlocked hits | Pass: sealed `inert=true`, button blocked=`true`; unlocked `inert=false`, Confirm deploy `hit=true dy=-0.47px`, Release tag `hit=true dy=0.14px`, checkbox `hit=true`; deploys `1 -> 2` | Pass: sealed `inert=true`, button blocked=`true`; unlocked `inert=false`, Confirm deploy `hit=true dy=0.06px`, Release tag `hit=true dy=-0.08px`, checkbox `hit=true`; deploys `1 -> 2` |
| Unlocked controls & keyboard focus | Pass: at `80%` peel, `inert=false`, `fullRadio=true`, `notify=true`, `tag="v2026.12.08-live"`, `focusOnDeploy=true` | Pass: at `80%` peel, `inert=false`, `fullRadio=true`, `notify=true`, `tag="v2026.12.08-live"`, `focusOnDeploy=true` |
| Reduced-motion determinism & snap | Pass: `0` of `661500` bytes differ at `45%`; snap open=`true`, snap close=`true`; `.motion-warn` shown (`1`) | Pass: `0` of `96000` bytes differ at `45%`; snap open=`true`, snap close=`true`; `.motion-warn` shown (`1`) |
| Synthetic `webglcontextlost` / `restored` | Pass: `onLost=1 (preventDefault=true)`, `onRestored=1`, `stage.lost=false` | Pass: `onLost=1 (preventDefault=true)`, `onRestored=1`, `stage.lost=false` |
| Smoke check (`stillDrawn`) & page health | Pass: `100.0%` drawn, `activeContexts=1`, `lost=0`, `openSnapshots=0`, `wrongDrawSize=0`, overflow `0` (`412/412`), `0` JS/console errors | Pass: `100.0%` drawn, `activeContexts=1`, `lost=0`, `openSnapshots=0`, `wrongDrawSize=0`, overflow `0` (`1280/1280`), `0` JS/console errors |

Live CDP pointer test in both viewports:
- Clicking Confirm deploy while sealed at `0%` kept deploys at `0` (`0 deploys · sealed under film`, `inert=true`).
- Dragging down-left from the top-right pull tab peeled the film and sprang to `100%` (`inert=false`, pill `Peeled (form active)`, badge `Ready`).
- Clicking Confirm deploy once unlocked submitted `#1 deployed · v2026.12.08-rc1 · canary 10% (purge)` and updated the badge to `Deployed`.
- Pressing Re-seal film sprang back to `0%` and restored `inert=true`.
- All 5 `Show the code` `#region` blocks loaded with `0` errors.

## Things that bit

- At DPR `2.625`, a `1px` CSS border on `.pf-viewport` snapped to `2` device pixels (`0.76px` CSS), leaving the inner canvas `450.48px` tall while `canvas.clientHeight` reported `450`. `ElementGL` sizes its buffer from `ResizeObserver` `contentBoxSize` (`1183` px), whereas `Math.round(450 * 2.625)` gave `1181` px, tripping my first `<= 1px` buffer check and leaving a `0.48px` child height delta. Measuring from `canvas.getBoundingClientRect()` fixed both (`formRectDiffH = 0.00px`, buffer `927x1183` matching `353.1x450.5` CSS px).
- Early micro-bubbles (`CELL = 44`, `occ <= 0.44`, stronger rim highlight) read slightly like water droplets over dark text. Widening the cell grid to `52px`, lowering occupancy to `0.34` and softening the rim alpha kept the subtle trapped-air look without competing with the form labels.
- Keeping peak WebGL contexts lean during live checks matters: the context-loss test initially opened a second fixture canvas inside the same test, which I trimmed to a single isolated fixture so peak simultaneous contexts stay at `2`.

## Not verified

- Physical touch drag feel, hardware GPU frame pacing during a spring peel, and TalkBack announcements as `#pf-form` transitions from `inert` to active on Chrome 159 for Android. Only headless SwiftShader at `412x915` DPR `2.625` and `1280x900` DPR `1` was run.
- The 5-argument 2D `drawElementImage()` fallback (which runs only when WebGL 2 `texElementSubImage2D()` is absent) and real browser-triggered GPU context loss under phone memory pressure.
- `npm run check:jank` (needs Playwright, not run in this slice).

## For the index

Chrome Canary `161.0.8207.0` (`2026-12-08`), primitives and WebGL: two direct `drawable` children (`<form>` + printed film `<div drawable>`) uploaded in one `ElementGL` WebGL 2 canvas (`927x1183`, `1.10 MP`, `8.37 MB` at `412x915` DPR `2.625`). Cylindrical curl shader changed `96.8%` of fixture pixels between sealed and bare and lifted Fresnel sheen pixels from `7588` to `14447` at `45%` curl. Keeping `#pf-form` `inert` until peel crosses `75%` blocked clicks while sealed and hit Confirm deploy at `-0.47px` offset (`0.06px` at desktop) once peeled; all 8 checks pass.
