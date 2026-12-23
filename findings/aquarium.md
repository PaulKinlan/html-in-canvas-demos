# Aquarium of list items (`/aquarium/`)

Results measured in headless Chromium 159.0.8154 (C159) in the cloud container on 2026-12-23. Nothing here has been run on the phone yet.

## Questions and results

| Question | Result | How it was found |
|---|---|---|
| Can a moving, scaled, tilted element take presses where it's drawn? | Yes. Each fish's matrix (item CSS pixels to canvas CSS pixels) is passed to `updateElementGeometry()` every frame, scaled by `geometryUnit()`. `elementFromPoint()` at the middle of a drawn fish found its list item ("Buy sprouts"), and a click there called it to the glass. | Live check 1 and a Playwright click, measured |
| Can a hit region be a perspective matrix? | Yes. A card turned 50 degrees about y with `m34 = -1/300` hit tested on its near side and not past its far edge. The card at the glass uses the same kind of matrix. | Live check 2, measured |
| Does a moved hit region answer straight away? | Only after something about the element changes. With no change to the element, the old spot still answered with the button after `updateElementGeometry()` moved it 150 px away, and still did two frames later. Toggling a `data-moved` attribute makes the old spot miss and the new spot hit at once, so the page does that every frame. | Live check 3 for the toggle, a Playwright script for the case without it, measured |
| Is a ripple drawn in the shader part of the hit region? | No. The hit region is one matrix per element. The ripple at the glass moves the picture by up to 0.85 CSS pixels from it on a 340 px card, so it stays. | Worked out from the shader constant (expected fail row) |
| Can the checkbox inside a fish be kept from ticking while it's still a fish? | Yes, with `preventDefault()` on the click in the capture phase on the canvas. | Live check 5, measured |
| Can the list be used from a keyboard? | Yes. Two presses of Tab from the first card brought "Buy sprouts" to the glass, Space ticked its box and Escape sent it back. | Playwright script with real key presses, measured |
| Can the card's own picture be read on a fish? | Yes, mostly. The shader squeezes the item's picture into the body and multiplies it by the fish's colour, so white turns orange or blue and the text stays dark. The text is never mirrored because the matrix is never flipped: the shader moves the head and tail instead. | Screenshots at device scale 2 |

## Things that bit

- The open card was drawn behind the fish because the sort put it first. The card goes last now, and the other fish fade into the water while it's open.
- A card turned in 3D needs `m33 = 0` on the clip matrix, or its z values fall outside the clip range. I put that in from the start, then took it out to see: a card held at 9 degrees was cut down to a strip about 12 px wide.
- The water is a 4 by 4 px drawable `div` with `pointer-events: none`, only so that ElementGL has a texture to draw the background quad with.
- The first caustics were thick worm shapes. Two layers with a higher power give thinner lines.

## Not verified

- Speed on my phone. The page sends one `aquarium-perf` report after 3 seconds of swimming, so `npm run reports -- --page /aquarium/` will show it.
- The noise uses the whole-number hash from PR 190, so the sand shouldn't show seams on the phone, but that hasn't been seen on it.
- TalkBack reading the canvas as a list.

## For the index

- Hit testing: a perspective matrix works as an `updateElementGeometry()` hit region. (Hit testing)
- Hit testing: non-affine bends drawn in a shader can't be described; the hit region is the box. (Hit testing, API requests: a per-element mesh or a hit-test callback would cover it)
