# A wish on a paper lantern (`/sky-lanterns/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-23. It drew 60 paints a second on my phone (Chrome 161, Android, 2026-12-23).

| Question | Result | Notes |
|---|---|---|
| Can a form's texture be kept after the form changes? | yes | One pass copies it into a target with mipmaps. The field is emptied in the same frame, after the copy. |
| Does the picture have the words if the field is emptied first? | no | The upload after the next `paint` event has the empty field. |
| Can a kept picture take input? | no | Only the element has a hit box. The canvas works out which lantern was tapped, and a list of buttons does the same for a keyboard. |
| Can text be ink that blocks light? | yes | The form has no background, and its alpha darkens the lit paper. |

## Not verified

- Touch on the phone, beyond opening the page.
- Typing with a phone's keyboard.

## For the index

- Copy an element's texture before you change the element and you have a snapshot that can move on its own (Chromium 157).

## Open ideas

- A shared sky, with other visitors' lanterns in it. It needs a live server part and some moderation.
