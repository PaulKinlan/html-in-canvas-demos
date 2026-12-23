# Throw a live card from one tab into another (`/fling-card/`)

Measured in Chromium 157 (headless shell, software rendering, two pages of one browser at 412 px, touch through CDP) on 2026-12-23. Not yet run on the phone.

Idea 68 ("Fling to hand over") in the ambitious experiences list. The question is whether a live form can be thrown out of one page and caught by another so that it reads as one object crossing between them.

| Question | Result | Notes |
|---|---|---|
| BroadcastChannel round trip between two channel objects of one name | 11.7 ms, caret values intact | Live check. |
| A form drawn turned 0.3 radians | takes a press at its turned field | Live check. |
| Second tab opened while the first holds an untouched card | the second tab starts empty ("here" answer to its "hello") | Scripted run. |
| Type "Left behind the bins", caret two from the end, throw right | tab A: handed over; tab B: card came in from the left with the text, caret at 18, hand-over 1 | Scripted touch run, two pages. Messages took 1 to 3 ms. |
| Throw with no other tab | comes back through the edge it left by after 600 ms | Built; not scripted. |
| No API | plain form | |

## How it's built

- The card is one form drawn by a 2D canvas. A throw's speed comes from the last 90 ms of the drag. A slide whose resting point would have the card's middle past an edge keeps its speed until the card is wholly gone.
- The hand-over is "coming", "claim", "take" on a BroadcastChannel, or on `storage` events where BroadcastChannel is missing. Each tab claims at once, saying whether it is hidden; the thrower waits 150 ms after a hidden claim for one from a tab in view.
- The catching tab writes the state into its own form and slides it in from the opposite edge, at the same place along the edge.

## Things that bit

- The first throw from the middle at about 18 px a frame stopped on the desk: the card had to be wholly off the canvas, about 550 px away. Now a throw that would carry the middle past the edge keeps going.
- The first arrival kept the thrown speed, so a hard throw would also have gone straight out of the catching tab. It now arrives at the speed that brings it to rest in the middle.
- The card isn't the same element in the second tab. Elements can't move between documents that are different pages; focus can't be carried either.

## Not verified

- On the phone, between two tabs: whether a background tab gets the messages and draws the card when you switch to it.
- Two windows side by side on a desktop, and the "Open another window" placement.
- Between two devices: it would need a server or a peer connection (as `/remote/` uses), which previews don't have.

## For the index

- A live form can be handed between tabs as state plus the edge and speed it left at; it's a rebuilt copy, not the element. (Cross-context)

## Fixed after review (2026-12-23)

- The catching tab used to wait 150 ms with `setTimeout` before claiming if it was hidden. On a phone the catching tab is always hidden, and Chrome holds back timers in hidden tabs, so the thrower's 600 ms would often run out (read in the code; headless tabs never count as hidden). Claims now go at once with a `hidden` flag, and the visible thrower does the waiting.
