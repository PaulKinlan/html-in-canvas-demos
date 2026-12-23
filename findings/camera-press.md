# Press a light switch panel through the camera (`/camera-press/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide at scale 2) on 2026-12-23, with the page's test video (a canvas `captureStream()`), not a camera. Not yet run on the phone.

Idea 73 ("The camera as the input device") in the ambitious experiences list. The question is whether something held up in front of the camera can press an element drawn over the view, and whether the element gets what a tap gives it.

| Question | Result | Notes |
|---|---|---|
| `elementFromPoint()` at a checkbox in a drawn panel, then `pointerdown`, `pointerup` and `click()` on it | found the checkbox; it got all three in order and was ticked | Live check. |
| A red dot in a canvas stream, played in a video, copied into 80 by 60 | 68 red pixels centred at 59.5, 19.5 (expected 60, 20) | Live check. |
| Test video dot held over Bright, All off, Lights, the brightness slider at 25% | each pressed after the dwell: brightness 100, everything off, lights on, brightness 23 | Scripted run. A dwell press needs about 2 s from a far target: the dot's travel, the pointer's smoothing and 0.9 s still. |
| Dot grown from 14 to 26 px over Evening | Evening pressed | Scripted run. The timing doesn't separate the push from the dwell here. |
| What the controls received | `pointerdown` and `pointerup` with `pointerType` pen, then `click`, all `isTrusted` false | Scripted run, event log on the page. |
| No API | plain panel next to the video | |

## How it's built

- Each frame the video is copied with `drawImage()` into an 80 by 60 plain canvas made with `willReadFrequently`, mirrored, and read there. The drawable canvas is never read.
- The pointer is the centre of pixels within 18° of the chosen hue, with enough saturation and light. A tap on the picture picks the colour there (one read, on the tap).
- A press is 0.9 s within 14 px, or the patch growing by half in 0.3 s. The element under the pointer is found with `elementFromPoint()`, through the canvas's hit regions, and sent pointer events and a click. A range is set from where along it the pointer is.

- The test video's dot visits each control in turn (Lights, brightness 25%, Evening, brightness 80%, All off, Bright) every 3.2 s, and each was pressed in a scripted run. A pointer held on one spot presses once and has to move off before it can press again.
- A tap on the picture is mapped through the crop before it samples a colour. A camera that answers after Stop or another button is shut at once.

## Not verified

- With a real camera, on the phone or a laptop: whether colour tracking holds up in a real room, and the frame rate with an 80 by 60 read every frame.
- The push press on its own, separated from the dwell.
- Hand tracking with a model (MediaPipe and the like) would give a pinch instead of a colour; that needs a model file the site doesn't have.

## For the index

- Script can press a drawn element through its hit region with `elementFromPoint()` and synthetic events, but they're untrusted, so nothing that needs a user gesture accepts them. (Input)
