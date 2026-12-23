# Riffle a stack of live recipe cards (`/riffle-stack/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at scale 2, touch through CDP) on 2026-12-23. Not yet run on the phone.

Idea 72 ("Riffle a stack") in the ambitious experiences list. The question is whether a pile of live forms can be riffled like a flip book and stopped on any card, which is then usable where it lies.

| Question | Result | Notes |
|---|---|---|
| A form drawn with `scale(0.4, 1)` | takes a press at its squeezed field | Live check. |
| A form that stops being drawn | still takes presses at its last place, until it's parked with `updateElementGeometry()` | Live check. |
| Slow 60 px drag down the thumb strip | settled on card 6 (3.75 cards from the drag, the rest from the release speed) | Scripted touch run. |
| Tap the notes on the settled card and type | the text went into that card (Risotto) | Scripted touch run. |
| A 40 px flick | ran on to card 11 and settled | Scripted touch run, screenshot mid-riffle. |
| Riffle to the start and back with the buttons | the note was still on its card | Scripted run. |
| No API | twelve plain forms | |

## Things that bit

- A card turned past edge on, to show its back, went off the canvas on the left: on a 412 px screen the stack fills most of the width. Cards now turn to edge on and join the pile on the left.
- Making a card inert or parking it in every paint would keep the canvas painting, because both raise another paint. Both are done only on a change.

## Not verified

- On the phone: how a riffle feels with the 4 ms `navigator.vibrate()` per card, and the frame rate while riffling.
- Screen readers: the strip has `role="slider"` but no keyboard handling; the Back one and On one buttons are the keyboard route.

## For the index

- A drawn element that isn't drawn in a paint keeps its last hit region; park it once when it goes. (Hit testing)
