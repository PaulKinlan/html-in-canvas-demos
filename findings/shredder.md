# A photo you can shred and pull back out (`/shredder/`, `lib/shred-strips.js`)

Measured in C157 (headless shell, software rendering, 412 px and 1280 px wide, device scale 1 and 2.625, mouse, touch emulation and keyboard) on 2026-11-30. Not yet run on A159.

The page comes from the weekly search for interface work (`docs/ui-watch/2026-11-30.md`). The idea is Gabriel Obholz's Photo Shredder, featured on Memorables, and the page links to both. The code and the copy are mine: I didn't see any source, and the original is a video on X that I couldn't open.

| Question | Result | Notes |
|---|---|---|
| A range as the native control under the gesture | works | Drag and range set one number. Arrow keys, Home and End move the photo. Letting go at 100 deletes it once all of it is in. |
| `stepUp()` fires `input` | no | Live check, expected to fail: value 50 to 51 and no event. The page calls its handler itself after a change made in script. |
| A clip around `drawElementImage()` shrinks the hit box | no | Live check: 0% ink below the clip, `elementFromPoint()` still returns the button there. |
| An element drawn later with `globalAlpha` 0 takes the taps where hit boxes overlap | works | Live check. On the page the shredder is drawn again last, and a tap on the heart once it is below the slot goes to the shredder. |
| The live part above the slot can be pressed | works | Heart pressed at 5% fed by mouse and by touch tap. At 30% the heart is below the slot. |
| A button moved down with its element is hit where it is drawn | works | Live check: found at the new place, not at the old one. |
| Strips from one copy | works | 16 strips of 12 px pieces, up to 304 `drawImage()` calls a paint. Live check: 1.12 ms at scale 2.625. The copy is taken again when the button changes. |
| Paint rate | 60 a second in software | Drag: longest gap 31 to 32 ms, up to 224 pieces. Fall: 17 to 30 ms, 256 pieces. Scale 2.625. |
| Touch drag on the photo | works in emulation | 88% fed, page scrolled 0 px (`touch-action: none` on the figure). |
| Pulling back | works | Range back to 0, photo whole, strips gone. |
| First step after a rest | fixed | A paint after a pause had `dt` 0.25 s and moved the photo 98% at once. Now the first step after 100 ms with no paint is one frame. |
| Reduced motion | no sway, deleted in one paint | |
| No API | plain HTML | The range is turned off and the status line says why. |
| Desktop, 1280 px | no horizontal overflow | |
| `npm run check:jank` | passes | cls 0, 0 reads, 9.8 MB in canvases, no WebGL context. `node tools/draw-size/audit.mjs`: no element drawn at the wrong size. |

## Things that bit

- A clip is not a hit-test boundary. Without the second draw of the shredder, the bottom of the photo inside the shredder could still be tapped.
- `status` as a bare name in a test script is `window.status`. Use `document.getElementById('status')`.
- The heart sits at the bottom of the photo, which goes in first, so it can only be pressed in the first few percent. That's how a real shredder would treat it, but it means the live part is mostly picture.

## Not verified

- Paint rate and gaps on a phone. The page reports each movement as `shredder` (`npm run reports -- --page /shredder/`).
- A real touch drag on a phone, and whether Chrome on Android cancels it.
- What a screen reader says for the range while the photo is deleted (the range is disabled and the photo is `inert`).

## Open ideas

- Put the button at the top of the photo, so it stays pressable until the end, and test a text field there: can you type into a photo that's half shredded?
- Strips that tear unevenly, with the cut edge drawn from a noise line, and a pile in the bin that keeps the strips.
- The same range under other "how far" gestures: a page torn off a pad, a card slid into a slot.

## For the index

- A clip around `drawElementImage()` cuts the picture but not the hit box (C157). To stop taps on the clipped-off part, draw another element over that area last, with `globalAlpha` 0.
- A range can carry a drag gesture's state, so the gesture works by keyboard. `stepUp()` from script fires no `input` event.
