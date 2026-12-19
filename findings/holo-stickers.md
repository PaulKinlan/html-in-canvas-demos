# Stickers made of buttons that peel off and stick back down (`/holo-stickers/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, mouse) on 2026-12-19. Not yet run on the phone.

The idea is Holo stickers by Jhey Tompkins (jhey.dev). The six stickers, the 2D peel and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A button drawn under a reflection matrix | comes out mirrored | Live check: red-left, blue-right becomes blue-left, red-right. |
| Its hit box | is mirrored with it | Live check. Where the unmirrored button would be is the canvas. |
| A draw clipped to one side of a fold, then an unclipped alpha-0 draw | nothing on the other side, and the whole hit box back | Live check. |
| Peel the lightning sticker from its right edge 160 px to the left with the mouse | it comes off, follows the pointer and sticks down on release | Scripted. |
| No API | plain buttons in a row |  |

## Things that bit

- The peel first drew the sticker flat while it was held, because "held" was in the flat case's test. Only the grab point decides now.
- The clear sticker looked white because its shadow was cast by a white fill. It's a 25% white fill now.

## Not verified

- Peeling by touch on the phone, and whether a 20 px edge is easy to hit with a finger.
- How the `color-dodge` sheen looks on the phone's screen.

## For the index

- An element drawn under a reflection matrix is mirrored, and so is its hit box (Chromium 157).
