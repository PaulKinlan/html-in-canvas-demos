# Taking one file out of a file input (`/file-tray/`)

Measured in Chromium 159.0.8154.112 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse clicks through Playwright) on 2026-12-25. Not yet run on Paul's phone.

The page comes from the weekly form controls research (`docs/form-controls-research.md`, "Ideas this points at, not built yet": a file input that can remove one file from several, by rebuilding `files` from a `DataTransfer`). It was built by the twice-weekly build run.

| Question | Result | Notes |
|---|---|---|
| Can `input.files` take a new `FileList` from a `DataTransfer`? | yes | Live check: three files in, then a list without the middle one. |
| Does assigning `files` fire `change` or `input`? | no | Live check. The page rebuilds its cards from `input.files` after every assignment. |
| Taking out the last file of a `required` input | `valueMissing` | Live check. Send then shows the browser's own message. |
| `FormData` after taking a file out | holds only the files left | Live check, and the demo's Send line listed the five files left after one was removed. |
| A drawn `<label>` round the file input | takes the press where it is drawn, and opens the picker | Live check for the hit. A click on the drawn Add files label raised Playwright's `filechooser` event. |
| A CSS transition inside the drawn form | drawn step by step from paint events | The cards slide after a removal. No frame loop runs for it. |
| Focus after a removal | moves to the next card's remove button | The focused button is gone with its card. `focus({ preventScroll: true })`. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus 0, 4.9 MB in canvases, no reads, no WebGL. |
| `drawElementImage()` sizes at device scale 2.625 | right | `node tools/draw-size/audit.mjs /file-tray/`. |

## Things that bit

- Picking files replaces what the input holds. To add to it, the page keeps the old list when the input is clicked and assigns old plus new on `change`.
- The torn halves are copied from the canvas before the card is removed. Copying after the removal copies the card that slid into its place.

## Not verified

- The file picker opened from the drawn label on a phone, and the tear's speed there.

## For the index

- A file in a multiple file input can be removed only by assigning `files` from a `DataTransfer` built without it; the assignment fires no `change` or `input`, `required` validity and `FormData` follow (Chromium 159, live checks). Works the same inside a drawn form.
