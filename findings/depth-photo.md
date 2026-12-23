# HTML cards standing in a photo (`/depth-photo/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL, and a software WebGPU adapter with `--enable-unsafe-webgpu`), 1000 by 800, with the checks in a hidden copy of the page. Idea 46 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

A photo of a courtyard is turned into a relief: a 192 by 128 grid whose vertices are pushed out along each pixel's ray to the distance its depth gives, in one three.js WebGL context. Three HTML cards (a café menu with order buttons, a note form, a sign) are `/lib/html3d.js` surfaces on planes in the same space, so the depth test hides the parts behind the lamp post and the tree, and the scene raycast in `HTMLSurfaces` sends a press there to the canvas. The photo is a render (`node tools/depth-photo/make-photo.mjs`, from `tools/depth-photo/scene.html`), so its true depth is known, stored as 16 bits in the red and green of `depth.png`. A button downloads Depth Anything V2 Small (`onnx-community/depth-anything-v2-small`, `model_quantized.onnx`, 27 MB, Apache 2.0) and runs it with ONNX Runtime Web 1.31.1 from jsDelivr: on the device from `webgpu()` in `/shared/backend.js`, passed as an option of the WebGPU execution provider, or on the CPU (WebAssembly) where `webgpu()` gives no device.

| Question | Result | Detail |
| --- | --- | --- |
| From the photo's own camera, does the relief look like the photo? | yes (measured) | Mean difference 1.2 of 255 over 981 pixels, cards hidden. |
| Does the lamp post hide part of the menu for presses as well as for the eye? | yes (measured) | A grid of 77 presses over the menu, the pointer set first so the raycast runs: 16 of 16 where the post is nearer reached the canvas, 61 of 61 elsewhere reached the menu. |
| And the tree in front of the note? | yes (measured) | 16 of 16 covered presses reached the canvas, 61 of 61 shown presses reached the note. At 412 by 900 (the narrow layout): post 13 of 13 and menu 57 of 57; tree 36 of 36 and note 41 of 41. |
| Can the relief say whether a card is on the ground or a wall? | yes (measured) | The slope of the relief under the anchor: the right-hand wall gives "wall", turned −90°, the floor gives "ground". |
| Does ONNX Runtime Web run on the page's own WebGPU device? | yes (measured) | A 136-byte test model (y = 2x + 1) with the device from `checkDevice()` passed as `{ name: 'webgpu', device }`: right answer, and ONNX Runtime called `requestDevice()` 0 times while it opened and ran (it called `requestAdapter()` once). |
| Does setting `ort.env.webgpu.device` share the device? | no (measured, probe page) | With only the environment setting, the session still opened its own device, and a buffer from it failed in the page's device with "is associated with [Device], and cannot be used with [Device]". |
| Can the model's answer stay on the GPU as a buffer of the page's device, for the page's own shaders? | no (measured) | `preferredOutputLocation: 'gpu-buffer'` on the shared device fails: "Failed to find allocator for device ... DeviceId:0". Handing ONNX Runtime a buffer of the page's device as the output (`Tensor.fromGpuBuffer`) or as the input fails with "There's no data transfer registered for copying tensors from Device ... DeviceId:1 to ... DeviceId:0". A device passed in is registered as device 1, and the GPU-buffer paths look for device 0. In one earlier probe with the environment setting also made, the `gpu-buffer` run never returned. With ONNX Runtime's own device (device 0) a `gpu-buffer` output works, but that is a second device. So the answer is read back once, on the tap, with `getData()`. |
| How good is the model's depth on this photo? | measured | After fitting scale and offset to the true disparity: correlation 0.982 and median error 0.25 m on the CPU route; 0.983 and 0.22 m on the WebGPU route. 504 by 336 input. |
| How long does it take? | measured, software only | CPU (WebAssembly): 2.2 s. WebGPU on the software adapter: 48.4 s, plus 2.5 s to open the session. Neither says anything about a phone. |

## Things that bit

- `webgpu()` gives no device on a software adapter, so on the test machine the button runs on the CPU. The WebGPU timing comes from a script that used `checkDevice()`.
- The first depth map was 8 bits, which put the back wall in steps 0.4 m deep at 13 m. The tool now writes 16 bits, and renders depth with a second renderer with no antialiasing, because blending two packed values at an edge mixes their bytes.
- The first place I put the note was on the tree's crown, so it stood in front of the tree. Anchors are photo coordinates, and the depth there decides the distance.
- A load-time read of the full depth picture would be 0.39 megapixels, over the jank guard's 0.25 for reads nobody asked for. The page reads it at the relief's 193 by 129 and reads the full size only on the tap that runs the model.
- With the model's depth, the sign on the wall sinks into it at one end: the model's wall isn't flat, and 12 cm off the wall isn't enough. I left it, because it shows where the model is wrong.

- In review by touch at 412 px, the first version wasn't usable on a phone: the portrait crop shows only the middle of the photo, so the sign was off the edge, the menu's Order buttons were behind the post, and Pin it was behind the tree. A stage narrower than the photo now gets its own anchors and bigger cards, the Order buttons are on the left, and Pin it is on the right.
- Picking your own photo kept the courtyard, squeezed to the new shape: three.js keeps a texture's storage at its first size. The texture is disposed before the new picture goes in. The file picker is also disabled while the model runs, so a new photo can't get the old one's depth.

- A card's plane is sized from the element once, so a card that grew (orders, pinned notes) was drawn squashed: the note went from 1.29 to 1.79 wide to high in its plane after three notes. The cards now have fixed heights with `overflow: clip`, and pinned notes are listed on the right, clear of the tree.

## Not verified

- Anything on the phone: the frame rate, the WebGPU route on a real GPU, the model's time there, and whether the 27 MB download and its memory fit alongside the page.
- A real photo with known depth. Your own photo runs, but has nothing to compare with, and its range is a guess (1.5 m to 14 m).
- Whether ONNX Runtime's device-0 assumption is a bug or intended. A later version may let a passed-in device's buffers reach the page's shaders.

## For the index

- 3D/ML (`/depth-photo/`): a depth model runs on the page's one WebGPU device when the device is passed as an option of ONNX Runtime Web's WebGPU execution provider (1.31.1); `ort.env.webgpu.device` alone does not share it. The output can't stay on that device as a GPU buffer (device 1 versus device 0), so it is read back once. A single photo's depth makes a relief that hides HTML cards for presses as well as for the eye (C159, headless).

## Open ideas

- Fill the holes behind the foreground (inpaint) so the camera can move further.
- Light the cards from the photo: sample its brightness around each card's foot.
- Run the model on a video, a frame at a time, and keep a card standing on the moving ground.
