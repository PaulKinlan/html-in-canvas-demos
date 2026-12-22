# A file dropped into nested folders (`/folder-drop/`)

Measured in Chromium 157.0.8103.78 (headless shell, software rendering, 412 px wide at device scale 2.625, 1280 px at scale 1, mouse drags through Playwright, touch emulation and keyboard) on 2026-12-21 and 2026-12-22. Paul ran it on his Android phone (Chrome 161, scale 3) on 2026-12-22. The phone numbers come from the three `folder-drop` reports that visit sent (`npm run reports -- --page /folder-drop/`).

The page comes from the weekly search for interface work (`docs/ui-watch/2026-12-21.md`). The idea is Nested Folder Drop by David Oti, and the page links to it. The code and the copy are mine. It's the first page on the site that uses HTML drag and drop on drawn elements.

| Question | Result | Notes |
|---|---|---|
| Does a native drag start from a `draggable` button at its drawn position? | yes | Scratch page: a drag from the drawn button fired `dragstart`. A press at its layout position, outside the picture, started nothing. |
| Do `dragenter`, `dragover` and `drop` reach a drawn element where it is drawn? | yes | Scratch page and the demo. A drag from a plain button onto a drawn one dropped on the drawn one. |
| Do the `dragover` targets match the folder the page drew at the pointer? | 44 to 47 of 44 to 48 | Six runs through three levels to Q4, including levels still sliding out. In the runs on 2026-12-22 one event a run landed 0.2 px inside the top edge of Documents and reached its list (`col0`). No event reached a different folder. The page now counts edge hits within a pixel separately. |
| The dragged element drawn under the pointer with `drawElementImage()` | takes the hit | Live check. The folders would get no `dragover`. |
| A copy of it drawn with `drawImage()`, the element parked | leaves the folder under it | Live check. The demo does this. |
| A level drawn part way through sliding out, at 70% scale | takes presses where it is drawn in that frame | Live check. |
| Two overlapping levels | the one drawn last takes the press | Live check. The deepest level is drawn last and on top. |
| Holding the card over a folder for 450 ms | opens its level | Three levels in one drag. |
| Paint rate during a drag | 60 a second | Longest gap 18 to 20 ms. Four `drawElementImage()` calls a paint with four levels open. |
| Does a long press on the card start an HTML drag on Android? | yes | Paul's phone, Chrome 161, 2026-12-22. Three drags, one dropped on Documents › Invoices › 2025, the folder drawn there, two let go outside a folder. |
| `dragover` targets matching the drawn folder on the phone | 1,397 of 1,652 | Three drags. 94 more landed within a pixel of a folder's edge and 161 (10%) reached another element. The page keeps the first five misses of each drag. Those 15 were all either within a few pixels of a folder's edge or in a frame where a level was sliding out, where the event reached the parent folder or list instead of the level drawn there. Touch drags go back and forth over edges far more than a mouse drag in the test browser, which is my guess for the higher share, not something I measured. |
| Paint rate during a drag on the phone | 60 a second | Longest gap 19 to 21 ms, two or three `drawElementImage()` calls a paint. |
| Taps (touch emulation) | work | Tap the card, then Work, Clients and Lupa. Lupa has no subfolders, so the tap moved the card there. |
| Keyboard | works | Enter on the card picks it up. Tab reaches the first level, Enter opens a folder. |
| No API | plain lists | Taps move the card. Drag and drop on the plain lists is the browser's own. |
| `npm run check:jank` | passes | cls 0, scroll 0, focus moves 0, 5.6 MB in canvases, 0 reads, no WebGL context. |

## Things that bit

- `all: revert` on a `draggable` button stops it being dragged. `-webkit-user-drag` goes back to `auto`, and no `dragstart` fires. This happens outside a canvas too (checked with two plain buttons). The page sets `-webkit-user-drag: element` after `all: revert`.
- The first test drags failed because the canvas was below the viewport and the pointer left it. A drag test has to scroll the canvas into view first.
- On a 412 px screen four levels can't sit side by side, so they overlap like cascading menus and the shallower names are cut. The open path is still marked, and the deepest level is whole.

## Not verified

- What the empty drag picture (`setDragImage()` with a 1-pixel GIF) looks like on a real screen. Headless Chromium draws no drag picture.
- Which element each of the 161 phone misses reached past the first five of each drag. The report keeps only five.

## Open ideas

- Drag a real file from the desktop into a drawn folder (`dataTransfer.files`).
- Drag between two canvases, or from a canvas into a plain list.
- The Chrome 162 menu elements as the folder levels, once a test browser has them.

## For the index

- Native HTML drag and drop works on drawn elements in Chromium 157: a drag starts at the drawn position, and `dragover` and `drop` reach the element drawn at the pointer (47 of 48 events in a run in the test browser, the other on an edge, none on a different folder). On an Android phone (Chrome 161) a long press starts the drag, and 1,397 of 1,652 `dragover` events reached the folder drawn at the pointer; the misses seen were near edges or during a slide.
- The dragged element must not be drawn under the pointer with `drawElementImage()`, because it takes the hit. Draw a `drawImage()` copy and park its hit box.
- `all: revert` removes the `draggable` behaviour of a button (`-webkit-user-drag: auto`).
