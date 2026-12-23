# Little people in the page (`/little-people/`)

Results measured in headless Chromium 159.0.8154 (C159) in the cloud container on 2026-12-23. Nothing here has been run on the phone yet.

## Questions and results

| Question | Result | How it was found |
|---|---|---|
| Does `Range.getClientRects()` on one character give a usable box inside a drawable canvas? | Yes. Each character gets its own box at its layout position, relative to the drawable element. | Live check 1, measured |
| How long does a per-character map of the page take? | About 1 ms for 411 characters (average of 10 runs). It runs only after a `paint` event names the page, a resize or a font load. | Measured with `performance.now()` in C159 |
| Can each letter's ink height come from `measureText()`? | Yes. `actualBoundingBoxAscent` gave 18.0 px for "h" and 14.0 px for "o" at 24 px. With the font box from `getClientRects()` that gives the top of each letter's ink in page coordinates. | Live check 2, measured |
| Can a person keep their place in text that is being edited? | Yes, with a live Range ending just after the letter under them. Five letters typed in front moved offset 3 to 8. Letters typed exactly at the boundary did not move it, which is why the boundary goes after the letter and not before it. | Live check 3, measured |
| Does typing in the drawn paragraph carry people along? | Yes. After `insertData(0, 'Look: ')` the two people on that paragraph moved right by 30 and 69 px (the second one's line rewrapped). | Measured with a Playwright script |
| Do pixels drawn over a drawn element take its presses? | No. `elementFromPoint()` at a block drawn over a button returns the button. The people never block a press. | Live check 5, measured |
| Does drawing the page off its layout spot (the shake) move the hit regions? | Yes, the hit region follows the draw position. | Live check 6, measured |
| Does the paint event name the element after its text changes? | Yes, one element named. | Live check 4, measured |
| Can the people react to the page scrolling? | Yes, by reading the canvas's `getBoundingClientRect().top` every frame and treating changes in its speed as a push. | Built; feel on a real phone not verified |

## Things that bit

- The page was fixed at 640 px tall, so a few more lines typed in the first paragraph pushed the checkbox and the floor off the bottom of the canvas, out of reach. The canvas now grows with the page, up to 1,200 px (found by typing 172 characters at 412 px wide, 2026-12-23, C159).
- The first version threw everyone off the top of the canvas. `scrollIntoView()` in the test moved the canvas hundreds of pixels in one frame, which gave a speed of 30,000 px/s. The speed is clamped to 2,500 px/s and the push to 700.
- The sign of the push is easy to get wrong. When the canvas speeds up downwards on the screen (scrolling up), the people are thrown up. When it speeds up upwards, they're pressed into the floor.
- A dark night background made the dark page text unreadable. A `multiply` fill over the drawn page turns the paper blue and keeps the ink dark.
- A wheel scroll is a jump, not a smooth movement, so on a desktop one notch up gives the biggest push. Grip strength is random between 320 and 1,000 so that only some people come off.

## Not verified

- How it feels on my phone: touch scroll flings, whether the people come off at a sensible speed, frame rate. Would be verified by scrolling the page on Chrome for Android.
- Map rebuild time on the phone.
- TalkBack: the people are pixels only. The status line under the canvas says how many people there are and how many are reading or asleep.

## For the index

- Text geometry: one Range per character inside a drawable element gives per-letter boxes; with `measureText()` ink ascent that is a per-letter surface. (Text and selection)
- Hit testing: canvas pixels drawn over a drawn element never take its press; only drawn elements have hit regions. (Hit testing)
- Live Ranges keep positions in drawn, editable text through edits; put the boundary after the character. (Editing)
