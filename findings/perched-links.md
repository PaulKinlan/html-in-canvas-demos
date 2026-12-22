# Birds perched on a row of links that scatter when you come close (`/perched-links/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is Follow by Jhey Tompkins (jhey.dev). The birds, the perches and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A Range over one letter, minus the link's box, plus the draw offset | lands on the drawn letter | Live check: black pixel at the computed middle. |
| A Range in a drawn element after the canvas draws it 100 px further right | moves 100 px, and so does the element's `getBoundingClientRect()` | Live check. I expected the Range to stay at the layout place and wrote the check that way first; it failed. |
| Links drawn one by one from inside a drawn `nav` | draw nothing | First version. Only direct children of the canvas can be drawn, so the links are canvas children now and the canvas has `role="navigation"`. |
| Pointer moved near sitting birds | they look up, then flee; links spring back up | Scripted run. |
| No API | plain row of links, no birds |  |

## Not verified

- A tap on a link on the phone: the birds should flee on `pointerdown` and the link should still navigate.
- Screen readers announcing the canvas as navigation with four links.

## For the index

- `Range.getBoundingClientRect()` inside a drawn element follows the canvas's last draw of that element, like the element's own box (Chromium 157). Text positions for effects can be read straight off the screen.
