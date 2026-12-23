# Screen melt between views (`/screen-melt/`)

Measured in headless Chromium 159.0.8154.112 (the Playwright headless shell in the cloud container, software rendering) on 2026-12-23, at device scale 2.625 and 412 CSS pixels wide unless a row says otherwise. Nothing here was run on a phone.

The page has three views of live HTML (`<section drawable>`) in one 2D canvas. Going from one to another draws the new view whole and the old view over it in columns that fall with Doom's melt rule (wipe_initMelt and wipe_doMelt: start offsets up to 15 ticks, neighbours within one tick, 1, 2, 3 ... rows a tick up to 16, then 8 rows a tick, 200 rows, 35 ticks a second). The links are ordinary links to `?view=`; the Navigation API intercepts them.

## Results

| Question | Result | Label |
|---|---|---|
| Can a `captureElementImage()` picture be drawn in columns with nine-argument `drawElementImage()`? | Yes. 20 columns of 12 px, each moved down, draw the right pixels (live check 1). | measured |
| What units is the source rectangle in under `ctx.scale(dpr, dpr)`? | The element's CSS pixels, for the element and for its `ElementImage` alike (live check 2, and a probe at scale 2). | measured |
| Where is the hit region of a live element drawn in columns? | On the last column only. An earlier column's drawn pixels pass taps through to what is under them (live check 3). Same as the piece-sized hit region found on `/captions/` and `/text-notes/`. | measured |
| Does a snapshot drawn over the new view take input? | No. The tap goes to the new view's button under the old pixels (live check 4). | measured |
| Does a `captureElementImage()` picture survive hiding its element? | Yes. The demo hides the old section right after the capture and draws the picture for 1.2 s. | measured |
| Does an element that is shown but not drawn keep a hit region? | Yes, at its layout box. In the first version of check 4 the old element stayed shown and undrawn, and `elementFromPoint()` over it returned its child, not the new view drawn on top. The old view has to be hidden or parked. | measured |
| Is a `drawImage()` copy of a drawable canvas tainted? | No. It reads back and `toDataURL('image/jpeg')` works (live check 5). | measured |
| Cost of recording 100 columns a frame | `captureElementImage()` 0.18 ms, the live element 0.41 ms, a `drawImage()` copy 0.23 ms (live check 6, headless, recording time only). | measured |
| Cost of a whole melt frame on the visible demo, 95 columns of 4 px | captureElementImage 0.28 to 0.33 ms a frame on average, the live element 2.08 ms, a copy 0.42 ms, with Smear on for the last two (191 draws a frame). | measured |
| Does the new view take taps during the melt? | Yes. With the melt running at 6 ticks a second, `elementFromPoint()` at all 12 room buttons of the map view returned the button for all three routes, and a real click toggled a room, while most of the screen still showed the old view. | measured |
| Can a second navigation interrupt a melt? | Yes. With the copy route the half-melted screen is copied and melted again. With the snapshot and live routes the old view is the view that was being revealed, so the half-melted picture is dropped. | measured |
| Does the back button melt? | Yes. Traversals to entries made in the document are intercepted and go through the same melt. | measured |
| Can the melt cross a real page load? | Yes. `pageswap` copies the canvas into a plain canvas and stores a JPEG data URL in `sessionStorage` (104 to 135 kB at scale 2.625). The new page decodes it 21 to 25 ms after its script runs and melts it off its first view. It also worked going back, where the browser loaded the page again. | measured |
| What does the new page show before the old picture has decoded? | Nothing: the paint loop draws nothing for up to 600 ms while it waits. Without that wait the new view would show for a frame and then be covered by the old one. | measured (headless), not verified on a phone |
| Reduced motion | The view changes with no melt. | measured |

## Things that bit

- The first probe threw `InvalidStateError`: `captureElementImage()` and `drawElementImage()` need the `drawable` attribute on the element.
- A 1-pixel source row at y = 0 for the smear picked up the rounded top edge and came out grey. Rows 4 and 5 give the colour of the view.
- `navigate` must not intercept a reload, or the reload does nothing.
- Playwright `innerText` of the check rows is empty because the table is folded; read `textContent`.

## Not verified

- Frame time of the melt on Paul's phone. The status line under the screen reports it after each melt.
- Whether the JPEG decode on a phone is quick enough that the 600 ms wait is never seen. The status line reports the decode time after a page load.
- Whether bfcache on a phone skips the page load when going back with "Load a new page" (then no picture is carried and there is no melt).
- A WebGL route (one texture, a shader that offsets columns) was not built. The 2D routes cost under half a millisecond a frame in headless, so I started there.

## For the index

- Drawing: a `captureElementImage()` picture accepts source rectangles in the element's CSS pixels under a scaled context. (2D canvas)
- Hit testing: a shown, undrawn child of a drawable canvas keeps a hit region at its layout box, above content drawn over it. (hit testing)
- Cross-document: a `drawImage()` copy of a drawable canvas is not tainted and can carry the picture across a page load through `sessionStorage` in `pageswap`. (cross-context)
