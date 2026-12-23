# Model village (`/model-village/`)

Results measured in headless Chromium 159.0.8154 (C159) in the cloud container on 2026-12-23. Nothing here has been run on the phone yet.

## Questions and results

| Question | Result | How it was found |
|---|---|---|
| Can the page's own scroll drive a camera along a path? | Yes. The canvas is `position: sticky` in a 2,800 px box. Each frame, how far the box has scrolled past (0 to 1) is how far round the loop the train is, eased a little, and the camera follows the train. There are no wheel or touch listeners. | Built; screenshots at 0, 0.3 and 0.65 of the way through |
| Do the shopfronts take presses where they're drawn, at the camera's zoom? | Yes. A button drawn under a 1.5 scale transform hit tested at its far end. | Live check 1, measured |
| Does drawing a piece of an element move its hit region? | Yes, the whole element's hit region moves to the piece (the copy of the focused control in the wagon). | Live check 2, measured |
| Can it be put back? | Yes. Drawing the section again, whole, into an empty clip puts the hit region back on the building and draws nothing. | Live check 3, measured |
| Does focusing a drawn control scroll the page by itself? | Not at any of five scroll positions tried (0, 900, 1,500, 2,100 and 2,700 px). The control's hit region was on screen each time because the canvas sticks, so the case where it isn't wasn't tested. | Measured with a Playwright script, with the page's own focus handler stopped |
| Can focus drive the scroll instead? | Yes. On `focusin` the page scrolls to the point on the loop nearest the control's building, and the train goes there. Focusing the postcard field moved the page and the train to the post office, and the text typed there showed in the wagon's copy. Tab from the bell went on to the pub and then the school. A tap on the wave button, the postcard and the bell left the scroll where it was. | Playwright script and a screenshot |
| Does `ctx.filter` blur a plain copy? | Yes. The tilt-shift bands are a half-size plain copy drawn back with `blur(1.2px)` and `blur(3px)`. | Live check 4, measured |

## Things that bit

- The first camera was too close: it felt big, not small. The zoom is now wide between buildings and closes in when the train is near one or a control has focus.
- The site's sticky menu bar covered the top of a canvas stuck at `top: 12px`. It sticks at 56 px.
- The first rows of buildings overlapped on screen. Back-row fronts need about 260 units of depth clear of the row in front at this projection.
- The track first ran behind the back row, so the train vanished behind the buildings it was visiting. It runs along the road in front of them now.
- Wagons were first drawn as screen-space slabs, which stood up on the curves. They're boxes in the village's coordinates now, with only the faces turned to the camera filled.
- I ran the build before taking the page's own `social.jpg` on the first two pages, so their link previews pointed at the site picture. Take the picture, then build, then commit.

- "Wave at the driver" had no handler, and tapping any control scrolled the page to its building, up to 1,870 px away. Another thread found both by touch. The driver waves back now, and only keyboard focus scrolls. `:focus-visible` can't tell the two apart for a text field, so the page remembers if the last input was a press or a key.
- Paul saw the rails cross. Both were the middle of the track moved up or down 6 px on the screen, so they met and swapped sides where the track turns to run up the picture. They're now laid out either side of the track in the village and then projected, and so are the sleepers and the ballast.

## Not verified

- Speed on my phone, in particular the four blur bands each frame.
- Scroll flings on a phone moving the train smoothly.
- What happens when a focused control's hit region is off screen, and what the on-screen keyboard does to the scroll.

## For the index

- Hit testing: a source-rectangle draw moves the whole hit region; a full draw into an empty clip restores it (already known from /captions/, confirmed here). (Hit testing)
- Scroll: a sticky drawable canvas driven by its parent's scroll position needs no input listeners. (Scrolling)
