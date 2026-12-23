# Baubles that reflect the page (`/baubles/`)

Added 2026-12-23. Each item in a wish list on a live form hangs on a tree as a glass bauble. Every bauble reflects the form's card, and its name is cut from the list item's own picture. Tap a bauble and it swings.

Measured in the test browser, Chromium 157 headless with software rendering (SwiftShader), 2026-12-23, 412 px wide (C157). Nothing here has been run on a phone yet.

| Question | Result |
|---|---|
| Can one element's picture be used many times as a reflection? | Yes. One texture, uploaded when a paint event names the form, is sampled by every pixel of up to 10 baubles along the reflected ray, and once more flat where the form is |
| Does only the real form take input? | Yes. The form is drawn where it's laid out and its hit box is never moved, so a press on a bauble reaches the canvas. The page uses it to push the bauble (a click on bauble 1 gave it a speed of -1.48 rad/s) |
| Can part of the texture be a label? | Yes. Each bauble's name is the rectangle of its list item's `<span>`, measured with `getBoundingClientRect()` and wrapped round the ball. The card has a background, so I take the dark pixels in that rectangle, not the alpha |
| Does a new list item hang a new bauble? | Yes. Typing "Reindeer" and pressing Enter made 8 items and 8 baubles |
| Which way round does the page read in a ball? | The right way round. The left of the ball looks at 0.40 across the card and the right at 0.60 (live check). A mirror facing the printed side would show it backwards, but the card faces you, not the tree |
| Does it stop? | Yes. 30 frames a second in the test browser, and none after 8 s with nothing swinging |

## Things that bit

- My first label used the picture's alpha in each item's box, and every name came out as a solid glittery band, because the card behind the list has a background. Taking the dark pixels fixed it.
- The first reflection mapped the whole canvas into the ball, and the card only showed in its bottom edge. The reflection now looks up the card's own rectangle.
- Ten items made the list wrap past the bottom of the card. Smaller type and a slightly taller card fit three rows.

## Not verified

- Speed on a phone. One full-screen pass for the tree (it twinkles, so it's redrawn each frame, with mipmaps) and one for the baubles with a loop over 10 balls. The page sends `baubles-perf`.

## Open ideas

- Let a press on a bauble go to the form at the point it reflects, as `/snowflake/` does for its copies.

## For the index

- Textures: one element texture can be sampled as a reflection by many objects and as labels cut from its children's boxes; only the flat draw takes input (C157).
