# A control panel whose sounds are made from a 48-character token (`/detent/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, no sound output) on 2026-12-19. Not yet run on the phone.

The idea is Detent by Jhey Tompkins (jhey.dev), which sounds a whole interface from a token. The synthesiser, the waveform rings and the code are mine.

| Question | Result | Notes |
|---|---|---|
| The same token, synthesised twice | identical samples | Live check: 10,674 samples for a tap. |
| The last character of the token changed | different samples | Live check: total difference 1276.4. |
| A disabled button drawn in a canvas | is what `elementFromPoint()` returns under it | Live check. The canvas plays its refusal on `pointerdown`. |
| A ring drawn round a control nested in a drawn row | lands on the control | Screenshot: the box comes from the row's drawn place plus the control's `offsetLeft` and `offsetTop` in the row. |
| No API | plain controls, still sounding |  |

## Not verified

- Any sound at all: the test browser has no audio output. The samples are checked, the speaker isn't.
- Whether a `pointerdown` on a disabled button reaches the canvas listener on the phone.

## For the index

- A disabled control drawn in a canvas is still the hit-test target (Chromium 157), so a page can react to a press on it from the canvas.
