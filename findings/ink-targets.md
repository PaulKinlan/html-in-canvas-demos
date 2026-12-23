# Hit targets the shape of their content (`/ink-targets/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at scale 2, touch through CDP) on 2026-12-23. Not yet run on the phone.

Idea 69 ("Content-shaped hit targets") in the ambitious experiences list. The question is whether a target can be the shape of what's drawn (only a letter's ink, or the whole of a bent word) rather than the box round it.

| Question | Result | Notes |
|---|---|---|
| Hit test the hole of a drawn 120 px "o" button | the button | Live check. A drawn element's hit region is its box. |
| Hit test where "l" is drawn over the right side of "o" | the "l" | Live check. The box drawn last wins. |
| Tap g, l, o, w in the overlap with the next letter, on their own ink | each time the browser's box was the next letter, and the page pressed the letter under the finger | Scripted touch run, four taps. |
| Tap the hole in the o | nothing pressed ("That was paper") | Scripted touch run. |
| Tap the ring between two letters | the link was followed | Scripted touch run. |
| Tap the middle of the ring | nothing | Scripted touch run. |
| No API | ordinary buttons and a straight link | |

## How it's built

- Each letter's picture alone is copied with `drawImage()` into its own plain canvas in one paint (clear, draw one, copy, then the real picture over it), at load and after a resize. Pixels are read with `getImageData()` only on a press, once per mask.
- A press goes to the topmost letter with ink under it. The browser's click on its box is cancelled. Keyboard clicks (`detail` 0) go to the focused button as usual.
- The link is drawn as 3 px source-rectangle slices round a circle. Its hit region is then parked with `updateElementGeometry()`, because a source rectangle draw moves the whole region to the last slice, and the page follows the link for a press in the ring's band. The slices (about 230 draws) are drawn once and copied into a plain canvas, which is drawn after that until a resize or a change of focus.

## Not verified

- On the phone: whether touch adjustment, which works on the boxes, sends a tap near a letter to a box the page then has to overrule, and how it feels.
- Screen readers: the letters are real buttons with `aria-pressed` and the ring is a real link, but this wasn't tried with TalkBack.

## For the index

- Hit regions are boxes. Ink-shaped or bent targets need the page's own hit test; an API that took a mask or a path for an element's hit region would make it direct. (API requests)
