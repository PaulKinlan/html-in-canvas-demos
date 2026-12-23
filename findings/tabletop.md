# A tabletop for two (`/tabletop/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. Not yet run on the phone or a tablet.

Idea 67 ("Tabletop for two") in the ambitious experiences list. The question is whether one live element can be used from two copies at once, one turned 180° for a person sitting opposite.

| Question | Result | Notes |
|---|---|---|
| One element drawn twice in a paint | both pictures drawn, hit region only at the last draw | Live check: the first copy's checkbox hits the canvas. |
| A `globalAlpha` 0 draw outside the paint event, at the first copy | moves the region there; the other copy hits the canvas | Live check. |
| A text field drawn turned 180° | takes the press at its drawn place | Live check. |
| Focusing the second side's text field | takes focus from the first | Live check. One focused element per page, so two people can't type at once. |
| Touch taps on the top copy, then the bottom copy, then the top again | each toggled the checkbox under the finger | Scripted run (CDP touch). The capture-phase `pointerdown` moves the region before the click. |
| Two fingers down together, one on each copy | no clicks at all, so nothing toggled | Scripted run (CDP touch). The page now notes each finger's control on `pointerdown` (after moving the region) and presses it itself on `pointerup` when another finger shared the screen. With that, both checkboxes toggled. |
| No API | list and both sets of controls shown once each | |

## Things that bit

- My first version left two simultaneous taps doing nothing. Chromium makes no `click` for a touch that overlapped another, so a two-person surface needs its own tap handling for that case.
- The list grows as items are added, and past six items it ran into the seam. My first fix dropped the oldest item, packed or not, without saying so (found in a review). Now a seventh item replaces the oldest packed one and says which, and with nothing packed it's refused with a message.
- The YOUR SIDE and THEIR SIDE labels sat behind the controls. They now run up the left margin of each half.

## Not verified

- On a real phone or tablet: two people tapping at the same moment, and whether the browser cancels the touches as a pinch.
- The on-screen keyboard when the top side's field has focus. It opens the right way up for the person at the bottom only.

## For the index

- An element drawn twice has its hit region only at its last draw; a `globalAlpha` 0 draw outside the paint event moves it. (Hit testing)
- Two overlapping touches produce no clicks, so a shared surface has to handle taps itself when two people press at once. (Input)
