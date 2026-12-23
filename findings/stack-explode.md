# Exploded stacking contexts (`/stack-explode/`)

Idea 33 of the "Ambitious HTML-in-canvas experiences" list. Measured in headless Chromium (the banner reports Chrome/159, software rendering, 412 px wide, touch through CDP) on 2026-12-23. Not yet run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can the browser's paint order be read from the page? | yes, from computed style | No API gives stacking contexts. `why()` lists the triggers (positioned with z-index, fixed, sticky, opacity under 1, transform, filter, backdrop-filter, blend mode, isolation, clip-path, will-change, contain, perspective, flex or grid item with z-index) and `paintOrder()` flattens negative z, the context, z 0 and positioned z-auto in tree order, then positive z. Live check: a `z-index: 9999` inside a transformed box comes out under a sibling's `z-index: 3`. |
| Lifted out and drawn in that order with no gap, do the layers make the page again? | yes, once a context's background is split off | Live check on a small page: 114 of 30,000 pixels (0.4%) differ by more than 90, all on the edges of the turned box. Before the split it was 3,101 (10.3%): the negative z-index box went under the context's opaque background. |
| Does a drawn element's picture include its own transform? | yes, clipped to its own box | Live check: a box with `translate(80px, 40px) rotate(20deg)` is cut off at its untransformed box. So a lifted layer gets `transform: none` and its transform goes in the matrix that places it. |
| Does every layer take presses while the layers are apart? | yes | One perspective `canvasTransform` per layer, given back to front along the view so the nearest layer wins where they overlap. Tested by touch at full spread: open the sort menu, pick "Climb", save a walk, press the add button, close the toast. |

## Things that bit

- A stacking context paints its background, then its negative z-index children, then its content. A single picture of the context can't go both under and over those children, so the background is copied onto a plain box that becomes its own layer and the context's own background is made transparent.
- A layer moved out of a parent with `overflow: hidden` is no longer cut by it. The contour lines spilled out of the app. The clip of each ancestor is measured before the move and the shader cuts the layer to it; when the layers part, the hidden part shows at 22% so you can see what was clipped.
- I froze `visibility` with the other inherited properties, which wrote `visibility: hidden` inline on the shut menu, and the menu could never open. `visibility` is left out now.
- `display: none` layers have no size to freeze. The menu shuts with `visibility: hidden` instead.
- In the first paint event after the move, `texElementSubImage2D()` threw "No cached paint record for element" for the layers that had just been moved in. Those wait for the next paint.
- A text wrap changed when a lifted badge was given its `offsetWidth` (rounded down). It's given its computed `width` and `box-sizing` instead.

## Not verified

- Speed on the phone: `stack-explode-perf` report after two seconds of movement.
- Whether the labels and the tilted layers read at the phone's size. The reasons are in an HTML list under the canvas for that reason.
- Anything that changes layout after the lift. The layers are measured once, so the app's buttons only change text and visibility.

## For the index

- Stacking contexts and paint order can be worked out from `getComputedStyle()` closely enough to take a page apart into drawable layers and put it back (0.4% of pixels differ, on antialiased edges).
- A context with negative z-index children has to have its background split onto its own layer, and a moved layer loses its ancestors' overflow clip.
- `texElementSubImage2D()` throws for an element moved into the canvas until a paint has recorded it.

## Open ideas

- Let the visitor change a z-index or remove a transform from the list and watch the layers re-sort.
- Run `paintOrder()` on any page through a bookmarklet and lift that page instead of the sample app.
