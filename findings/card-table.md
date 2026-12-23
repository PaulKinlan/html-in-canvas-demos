# A card table across two tabs (`/card-table/`)

Measured in headless Chromium 159.0.8154.112 (412 px wide) on 2026-12-23. Not run on the phone.

| Question | Result | Notes |
|---|---|---|
| Can two tabs play cards that are live forms? | yes | Playwright, two pages in one browser context, by emulated touch: the second tab sat down, both played, both worked out the same result, one played early for the next round, one left and the machine took over. |
| Does either page hold the other's card before it's shown? | no | Only the slot and a SHA-256 hash of the card with a random number are sent first. The card is sent when both hashes have arrived, and its element is built then. Live check: five cards in the page and five backs with no kind. |
| Does a form card survive the channel? | yes | All five kinds rebuilt from the message gave the same FormData. |
| How long does a message take? | 0.7 ms there and back, 1.3 ms at the 95th percentile | 60 messages over a BroadcastChannel between two pages, neither of them throttled. |
| Where does a tap on an `inert` control in a drawn form land? | on the form | That's what lets a tap anywhere on a card in the hand pick it up. |
| Is the game fair? | yes, for machine against machine | 20,000 games of the machine player against itself: 9,086 to 9,267, with 1,647 draws. Nobody's coins went below zero. Copy wins most often (55%) and Catch least (24%). |

## What went wrong

- `window.open()` without `noopener` copies `sessionStorage` to the new tab. The context guard keeps its crash marker there, so the new tab said the page had crashed and wouldn't draw. The page opens the seat with `noopener`.

## Not verified

- Two tabs on Android, where the one behind may be frozen. A message should be waiting when it comes back, but that wasn't tested.
- Frame rate on the phone (`card-table-perf` report), the on-screen keyboard over the Word card, and a screen reader.

## For the index

- `window.open()` copies `sessionStorage`, including the context guard's crash marker. Use `noopener` when a page opens a second copy of itself.
- A tap on inert content in a drawable form targets the form in Chromium 159.
