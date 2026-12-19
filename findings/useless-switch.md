# A switch that turns itself back off (`/useless-switch/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at device scale 1 and 2.625, mouse and keyboard) on 2026-12-19. Not yet run on the phone.

The idea is Impossible Toggle by Jhey Tompkins (jhey.dev, from the watch list Paul asked for on 2026-12-19). His has a bear. The cat, the lamp and the code are mine.

| Question | Result | Notes |
|---|---|---|
| An empty button drawn last with `globalAlpha` 0 over the switch | takes the tap | Live check. The switch beside it still takes its own. |
| The same button parked with `updateElementGeometry()` | gives the tap back | Live check, after an attribute toggle. |
| A custom property that moves a child of a drawn label | raises a `paint` event | Live check, within a frame. |
| `checked = false` from script | no `input`, no `change` | Live check. The page writes the result into an `<output role="status">`. |
| Mouse click on the paw while it pushes | shoos the cat | The click reached the paw's button at the paw. |
| Keyboard | works | Tab reaches the switch, Space toggles it. The paw's button is `inert` while the cat is away. |
| No API | plain HTML | The cat turns the switch off after 1.2 s. |
| `node tools/draw-size/audit.mjs` | 0 calls with no size |  |
| `npm run check:jank -- /useless-switch/` | passes | cls 0, scroll 0, focus moves 0, 4.3 MB in canvases, 0 reads, no WebGL context. |

## Things that bit

- The thumb is a span over the checkbox, not `::before` on it, so the page can read where it is and move it with `--pos`.
- A finger held on the switch is a `pointerdown` on the label. The page stops the push until `pointerup` anywhere.

## Not verified

- Any of it on the phone: whether a tap on the paw beats a tap on the switch under the finger's whole contact area.
- What a screen reader says when the cat unchecks the switch, which fires no event.

## For the index

- An empty element drawn last with no alpha blocks input to a drawn control under it, so a drawing that isn't an element can be made pressable (Chromium 157).
- `checked` set from script fires no `change` event, including on a drawn checkbox.
