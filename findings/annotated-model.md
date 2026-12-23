# Annotated generated model (`/annotated-model/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL, 412 by 900), with the checks in a hidden copy of the page. Idea 40 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

A rangefinder camera made of named parts sits on a turntable. Each part has an HTML card pinned to it by a leader line; the cards face the camera, follow their parts as the model turns and explodes, and change the model: the engraving round the focus ring and the nameplate are drawable elements used as textures, the shutter card turns the dial, the back card opens the door.

| Question | Result | Detail |
| --- | --- | --- |
| Does text typed in a card become the texture on a curved part? | yes (measured) | The engraving `div` (664 by 40 px) on an open cylinder; after an `input` event its texture uploads went from 1 to 2 on the next paint. |
| Is a card in front pressed where it is drawn? | yes (measured) | Lens card field projected to (306, 667); `elementFromPoint` returned the field. |
| Is a card whose part has turned away pressable? | no, by design (measured) | Opacity 0.3, `inert`, `hit: 'none'`; the projected point reached the canvas. |
| Do cards follow their parts when the model explodes? | yes (measured) | Lens card moved 1.11 world units, top plate card 0.30, back door card 0.66. |
| Does an element added with `hit: 'none'` take input? | no (measured) | A press on the engraved ring reached the canvas. |
| Cards depth-tested against the model on a 412 px screen | unreadable (seen in a screenshot) | Cards pulled in to stay on screen sank into the lens. Replaced by drawing cards over the model and dimming the far ones. |

## Things that bit

- An image-to-3D GLB (TRELLIS.2, Hunyuan3D) is one fused mesh, so it has no parts to explode or pin to. Part-aware pipelines such as Hunyuan3D-Part (P3-SAM segmentation, X-Part generation) are what would make a real generated model work here. This page builds its model in code, a group per part, as such a pipeline would return it.
- Cards placed by pushing out from the model's axis run off a phone screen. Each card's centre is projected, clamped so the whole card stays inside the view, and unprojected at the same depth.
- The live checks pose the model, so they run in the hidden copy, and they scroll that copy's stage into its own window first: the stage sits below the fold, and `elementFromPoint` returns null for a point outside the window.
- The `HTMLSurfaces` occlusion raycast only runs at the pointer, so a check that asks "is this card in front" has to set `surfaces.pointer` to the point first, as a real pointer would.

## Not verified

- Frame rate on the phone, and dragging the turntable by touch with the cards still pressable.
- A real generated model: drop in a part-segmented GLB (needs `GLTFLoader`, which isn't vendored) and set each card's `data-part` to a mesh name.

## For the index

- 3D (`/annotated-model/`): a drawable element wrapped round an open cylinder takes typed text as a live texture; an element added with `hit: 'none'` takes no input; cards pinned to parts follow an explode (C159).
