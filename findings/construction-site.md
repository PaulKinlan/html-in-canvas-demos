# Construction site (`/construction-site/`)

Idea 21 from the ambitious experiences list. Results measured in headless Chromium 159.0.8154 in the cloud container on 2026-12-23. Nothing here has been run on the phone yet.

## Questions and results

| Question | Result | How it was found |
|---|---|---|
| Can the paint event say which part of a page changed? | Yes, if the parts are drawable. Changing a paragraph named the paragraph, its section and the article, and not the heading or the input beside it. | Live check 1, measured |
| What does it say with only the outer element drawable? | It names the outer element for every change. | Scratch page, measured |
| What does the `MutationObserver` miss? | A field's value and a checkbox's state. The paint event named the field and there were 0 records. | Live check 2 and a scratch page, measured |
| What does the paint event miss? | A change with nothing to see (a data attribute): 1 record, nothing named. | Live check 3, measured |
| Is a part that only moved named? | No. The section moved 21 px and wasn't named. | Live check 4, measured |
| Does the event name parts that haven't changed? | Yes. A blinking caret named the heading 5 times in 2.5 s. Scrolling the canvas into view named nested parts that had been outside the window. | Playwright script and a scratch page, measured |
| Is a nested drawable part in the outer one's picture? | No, it's left out, even when it's never been drawn by itself. | Live check 5, measured |
| Can small edits be told apart? | Yes. Typing two words into the heading called the joiner for part of the heading. Comparing the words from both ends gives the ones that differ. | Playwright script, measured |
| Does scrolling away and back send anyone? | No. | Playwright script, measured |

## Things that bit

- `offsetTop` of a nested part is counted from the nearest drawable part around it, so positions have to be added up.
- The page scrolled itself by about 20 px when the heading wrapped on to a new line. The canvas grew and the browser kept what was under it still. With `overflow-anchor: none` on the page it moved 4 px in the same script.
- Playwright's screenshots hide the caret by setting a style on every field, and the observer sent the painter for all of them. Pass `caret: 'initial'`.

## Not verified

- The phone: the on-screen keyboard, the speed of the build, and if a nested part that starts outside the window is drawn whole.
- TalkBack.

## For the index

- The canvas, the attributes and the paint event: with drawable parts nested in a drawable element, `changedElements` names the part that changed and every drawable part around it, including for a field's value, which a `MutationObserver` doesn't report. measured, C159, `/construction-site/`.
- The canvas, the attributes and the paint event: a blinking caret raises a paint event for the drawable part it's in about twice a second. measured, C159, `/construction-site/`.
