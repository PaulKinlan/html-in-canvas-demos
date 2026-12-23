# Carry words out of a message into a form (`/word-objects/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide, touch through CDP) on 2026-12-23. Not yet run on the phone.

Idea 64 ("Words as objects") in the ambitious experiences list. The question is whether a word on a page can be picked up as an object with its own picture and carried into a form field, and whether the field can answer before the drop.

| Question | Result | Notes |
|---|---|---|
| A word's Range rectangle when the drawn paragraph moves 80 px | moves 80.0 px | Live check. Range rectangles inside a drawn element are in drawn space. |
| `caretPositionFromPoint()` at the middle of the drawn "Friday" | offset 23, inside "Friday" (20 to 26) | Live check. |
| A date input given "Friday", then "2027-03-12" | "" then "2027-03-12" | Live check. The page converts before it sets a value. |
| Drag "Friday 12 March" to Date | 2027-03-12, shown as 12 Mar 2027 while held | Scripted touch run. |
| Drag "Rosa's" to Time | red outline, refused, flew back | Scripted touch run. |
| Drag "7:30pm" to Time, "six" to Guests, "Okafor" to Name | 19:30, 6, Okafor | Scripted touch run. |
| Tap "07700 900123", then tap Phone | went in | Scripted touch run. |
| Drag "window", then "table", to Notes | "window table": the second word went in at the caret with a space | Scripted touch run. |
| Drags on the message | the page didn't scroll | Scripted touch run. The message has `touch-action: none`; the rest of the canvas has `pan-y`. |
| No API | plain message and form | |

## How it's built

- The message's one text node is cut into pieces: regular expressions for dates, times and phone numbers, then `Intl.Segmenter` words for the rest. Each piece is a Range.
- On pickup the piece's pixels are copied off the canvas with `drawImage()` into a small plain canvas, one rectangle per line, and the place is painted over as a hole.
- Each input type has a converter: next occurrence of a day and month for `date`, 24-hour time for `time`, digits or a number word inside `min` and `max` for `number`, ten digits for `tel`, the word itself for text, which goes in at the caret with `setRangeText()`.

## Not verified

- On the phone: that a finger on the message carries a word and that a finger elsewhere scrolls the page.
- Screen reader use. The drag has a tap, tap route, but neither was tried with TalkBack, and there is no keyboard route yet.
- Mouse use was not scripted.

## For the index

- Range rectangles inside a drawn element give a word's place in the canvas's picture, so its pixels can be copied with `drawImage()` and carried. (Text)
- A typed input refuses a value in the wrong form when it's set, so a page that drops text into one converts it first. (Forms)

## Fixed after review (2026-12-23)

- Tap a word, then tap the Date or Time field: the tap's click went through, which on Android would open the date picker over the word as it landed (read in the code, not seen). The click is now cancelled with `preventDefault()`.
- The bottom of the form was cut off at 412 px. The canvas is 560 px tall instead of 520.
