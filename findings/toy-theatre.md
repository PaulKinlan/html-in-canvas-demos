# Toy theatre (`/toy-theatre/`)

Idea 4 of the "Paper, dioramas and pop-up books" group. A paper theatre playing Edward Lear's *The Owl and the Pussy-cat* (1871), drawn with `lib/paper-stage.js` on one ElementGL canvas: back cloths, a floor, scenery flats, characters on rods (buttons), a speech bubble (`role="status"`), a curtain, the proscenium arch and the script. The script is an `<article>` with one `<section>` per scene and ordinary links to `#scene=N`.

Question: can navigating between sections drive a stage change while the outgoing scene stays live until it leaves?

## Results

Measured in headless Chromium 159.0.8154.112 (SwiftShader), 2026-12-23, at 412 px wide and device scale 2.625.

| What | Result |
|---|---|
| `navigation.intercept()` holding a hash navigation for a 300 ms handler (live check) | Address changed when the handler ran, committed after 1 ms, finished after 429 ms |
| Back after two pushes (live check) | Events: `replace #scene=2`, `push #scene=3`, `traverse #scene=2`; the traverse can be intercepted |
| Press through the arch's evenodd hole, and on the painted part over a character half off stage (live check, 2D canvas) | Opening: the character. Painted part: the arch |
| A piece only in the outgoing scene moves out and is gone by t = 0.55 (live check) | Gone at step 11 of 20 |
| Touch on the Owl, then the "Scene 2" link, then the Piggy-wig, then "Scene 3", then the Turkey, then Back (CDP touch) | Each line showed, the address changed, Back ran 3 to 2 |
| Touch on the Piggy-wig while it leaves, change slowed to 8 s | It said its line (`pointerdown`, `pointerup` and `click` all on `#pig` at 2.1 to 2.5 s) |
| Same at the normal 1.6 s | The touch arrived about 400 ms after it was aimed and went to the canvas: the Piggy-wig was already behind the arch |
| `srcdoc` frame, link to `#scene=2` | Resolves against the parent's address, `hashChange` false, `canIntercept` false |

## How it's built

- `pose(a, b, t)` gives every piece's place during a change. A piece in both scenes walks (eased, with a hop for characters); one in only the old scene slides out to its wing by t = 0.55; one in only the new scene slides in from t = 0.45. Back cloths fly: the old one goes up from 0.1 to 0.6, the new one comes down from 0.35 to 0.85.
- Anything that goes up into the flies (back cloths, rods, the curtain) is drawn only below the height where the top of the arch hides it from the camera, with `rect` so the picture isn't squashed.
- The floor writes stencil 1 and the back cloth stencil 2, and each flat and character throws a shadow onto both.
- `go(n)` resolves on a timer as well as in the frame loop, so a navigation still finishes when the canvas is off screen.
- 23 Dec 2026 quality pass: the theatre starts turned 7 degrees and looking down 8, so the scenery separates; the backdrops and floor have a warm glow from the footlights and darken towards the flies; the moon has a halo and a reflection.

## For the index

- The Navigation API's `intercept()` can hold a same-document navigation until a canvas animation finishes, and Back arrives as a `traverse` through the same event (Chromium 159).
- A `srcdoc` frame resolves a fragment link against its parent's URL, so a check that navigates a fragment needs a real same-origin document in the frame.
- In a WebGL drawable canvas, a sheet with a `clip-path` evenodd hole whose hit box is set last works as a mask for presses: things behind the painted part can't be pressed.

## Not verified

- Frame rate and tap timing on my phone. A tap on a character as it leaves at full speed needs the phone: the test browser's touch latency was about 400 ms.
- Tilt to look into the stage (`deviceorientation`) needs a real device.
- Screen reader reading of the bubble (`role="status"`, `aria-live="polite"`).

## Open ideas

- Lower the curtain between scenes, and raise it on the new scene.
- Lighting cues: dim the house lights and the footlights as part of a scene's markup.
- Let `<dialog>` or popovers be the characters' asides.
