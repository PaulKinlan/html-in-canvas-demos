# Game UI before and after a style filter (`/after-filter/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL, 412 by 900), with the checks in a hidden copy of the page and the filter's clock fixed. Idea 43 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

A three.js town square goes through a painterly full-screen filter that stands in for a neural restyle (a warp of up to about 7 CSS pixels, a four-quarter Kuwahara filter, colour bands, inked edges, paper grain). A game HUD fixed to the camera and a café sign standing in the square are drawn elements (`/lib/html3d.js` surfaces). A switch moves both between layer 0, drawn into the scene target before the filter, and layer 1, drawn after it. The filter pass writes the scene's depth with `gl_FragDepth`, so layer 1 is still depth-tested against the scene.

| Question | Result | Detail |
| --- | --- | --- |
| Does HUD text drawn before the filter stay as it was? | no (measured) | 45.7% of the quest text's pixels within 24 levels of the unfiltered frame, mean difference 50.2 levels. Not readable at full strength. |
| Does HUD text drawn after the filter stay as it was? | yes (measured) | 100.0% match, mean difference 0.0. |
| Can a sign in the world be drawn after the filter and still go behind the scene? | yes (measured) | Dish names 100.0% match; where the lamp post crosses the sign, hiding the post changes the picture by 199 levels, so the post (filtered) is in front of the sign (unfiltered). |
| Before the filter, does the drawn button stay over its hit box? | no (measured) | The warp moves the Map button's picture 4.6 CSS pixels from its hit box at full strength. The hit box doesn't move, so a press on the edge you see can miss. |
| Does the sign's button take a press? | yes (measured) | With the pointer set at the button's projected centre, `elementFromPoint()` reached it before and after the filter. The first version failed: the HUD plane covers the whole view, counted as in front of the sign and parked its hit box (found by a review thread on 2026-12-23). |
| Can the page read its own text back with `TextDetector`? | no (measured) | `TextDetector` is missing (Shape Detection text is behind a flag). The page counts pixels against an unfiltered render instead. |

## Things that bit

- A full-screen HUD plane is an occluder for every press unless it has `userData.noOcclude`. The sign's button never worked until that was set. A check now presses it the way a finger does.

- The third pass drew `scene.background` again and covered the filtered frame with sky. It is set to null for that pass.
- The sign check first counted the whole menu and got 95.6%: the prices sit behind the lamp post, and the post is filtered in one render and not in the reference. It counts the dish names now.
- The filter's output has to go through three's `colorspace_fragment` and the read target has to be `SRGBColorSpace`, or the filtered pixels and the pixels drawn after it are stored in different encodings and every comparison is off.

## Not verified

- The frame rate on a phone. The Kuwahara pass takes 64 samples a pixel at up to 1.5 device pixels per CSS pixel.
- A real neural restyle. The answer for one should be the same or worse for text drawn before it (a model redraws glyphs), but that wasn't run.
- `TextDetector` on a Chrome with the experimental flag on, which would let the page check the words rather than the pixels.

## For the index

- 3D (`/after-filter/`): for text to survive a full-frame restyle, draw the element after the filter. Writing the scene depth from the filter pass (`gl_FragDepth`) lets world-space HTML drawn after it still be hidden by the scene. Before the filter, a warp moves the picture off the hit box (C159).

## Open ideas

- A middle route: draw the element before the filter but have the filter skip pixels where the element's alpha is set, so it takes the scene's lighting but keeps its glyphs.
- Style the HTML itself (CSS filters, a matching font) so text drawn after the filter doesn't look pasted on.
