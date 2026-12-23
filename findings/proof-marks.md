# Proofreading marks that edit the real text (`/proof-marks/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone.

Idea 63 ("Proofreading marks as edits") in the ambitious experiences list. The question is whether ink drawn over a transformed, drawn article can be mapped back to text offsets and applied as real edits.

| Question | Result | Notes |
|---|---|---|
| `getBoundingClientRect()` of a Range inside a drawn element turned 10° | in drawn space: its centre is the flat centre turned by hand (0.0 px off) | Live check. So word boxes and strokes are in the same space and need no inverse matrix. |
| `execCommand('delete')` on a Range selected in a drawn contenteditable, then `execCommand('undo')` | the word goes, then comes back | Live check. |
| A stroke along a turned line through two words | read as a line through them, not under | Live check, on generated points. |
| `caretPositionFromPoint()` at the middle of a word on an article turned -6° | an offset inside that word | Live check. |
| Mouse strokes on the page: strike, underline, circle, caret, long line up | deleted "really calm", made "chips" bold, selected "harbour wall", put the cursor after "bicycle" and typing went there, moved the last paragraph to the top | Scripted run (Playwright mouse). |
| No API | plain editable article, no pen | |

## Things that bit

- Deleting only the words left two spaces behind. The delete now takes the space after the last word, or before the first if there is none after.
- Shapes are judged after turning the stroke back by the sheet's angle; judged on screen, a strike across a long line on the turned sheet looked like a slope.

## Not verified

- Strokes by finger on the phone, with `touch-action: none` on the desk in Pen mode. The page has to be scrolled from outside the desk in that mode.
- Whether the on-screen keyboard opens after a caret mark (focus is moved from a `pointerup`, inside the gesture).
- How the selection highlight looks in the drawn article on the phone after a circle.

## For the index

- Range rectangles of text inside a drawn element are in drawn space, like the element's own rect. Hit-testing ink against words needs no inverse transform. (Text and selection)
- `execCommand()` edits and undo work on a Range in a drawn contenteditable. (Editing)

## Fixed after review (2026-12-23)

- Undo used the browser's stack for text edits and a separate stack for moves, so move, delete, Undo, Undo left the move in place for good. One stack of the article's HTML now holds both, in order (scripted: move, delete, Undo brought the word back with the move kept, a second Undo put the paragraph back).
- A long article ran off the desk. The desk now grows with the article up to 1,400 px (scripted: four added paragraphs, desk 560 to 1,114 px).
