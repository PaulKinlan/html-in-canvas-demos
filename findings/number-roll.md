# Numbers that roll digit by digit in an output (`/number-roll/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, scripted values) on 2026-12-19. Not yet run on the phone.

The idea is number-roll by Jhey Tompkins (jhey.dev), a custom element that rolls digits with CSS. Cutting the digits from pictures of a native `<output>`, the pairing about the units digit, the three cards and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A `captureElementImage()` picture taken before an output's text changes | still shows the old text | Live check: 239 dark pixels for "1" in the picture, 956 for "1111" live. |
| Drawing that picture somewhere else | moves the element's hit box to the picture | Live check. I expected the opposite. A tap where the button itself was drawn went to the canvas. |
| A whole-output draw clipped to one span's column | draws nothing outside the column | Live check: 0 dark pixels over the first "8", 330 over the second. |
| £1,290.25 to ¥1,290 | 1,290 stays still, the pence and the sign fade | Scripted. Pairing about the units digit. |
| 1,999 to 2,000 | four digits roll, the comma stays | Scripted. |
| No API | plain outputs that change without rolling |  |

## Things that bit

- Pairing characters from the right made a currency change roll every digit, because one side had pence. They're paired about the last digit before the decimal point now.
- Rolling digits ran past the card's edge. Each roller is clipped to its card.
- The fixture elements needed the `drawable` attribute: without it `drawElementImage()` throws.

## Not verified

- How smooth the roll is on the phone, with up to 20 clipped draws a frame.
- What a screen reader says when an output's spans are replaced (it has the whole number as its `aria-label` too).

## For the index

- Drawing an ElementImage from `captureElementImage()` moves the source element's hit box to where the picture is drawn (Chromium 157). A page that draws an old picture of a control must draw the control again afterwards.
