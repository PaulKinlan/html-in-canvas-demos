# Hands in the air (`/hands-in-air/`)

Idea 36 of the "Ambitious HTML-in-canvas experiences" list. Measured in headless Chromium (the banner reports Chrome/159, software rendering, 412 px wide) on 2026-12-23, with the page's pretend hand and Chromium's fake camera. Not yet tried with a real hand in front of a camera.

| Question | Result | Notes |
|---|---|---|
| Can a press from camera input reach the drawn element under it? | yes | `elementFromPoint()` at the pinch point finds the drawn control (the pretend hand's overlay is set to `pointer-events: none` for the lookup). Tested with the pretend hand: a pinch on Next moved to step 2, a pinch on a checkbox ticked it. |
| Do the control's handlers run as for a tap? | yes | Live check: a drawn button's listeners see `pointerdown`, `pointerup` and `click`, all untrusted. A handler that checks `isTrusted` would ignore them. |
| Does a scripted press give user activation? | no | Live check (expected to fail): `navigator.userActivation.isActive` is false after `click()`. Vibration, full screen, popups, the file picker and starting sound can't be done from a pinch. |
| Does the picture update? | yes | Live check: `click()` on a drawn checkbox raises a paint event that names its label. |
| Can MediaPipe's hand landmarker run beside the page's one WebGL context? | it adds one | With `delegate: 'CPU'` it still made a 640 by 480 WebGL context: the context guard counted 2 active after the camera started. The page's drawing uses one. Loading took the bundle (168 KB), the wasm (13.8 MB) and the model (7.8 MB) from jsDelivr and Google storage. |

## Second version (23 December, after Paul tried it)

Paul, on his computer: "the pinch doesn't actually press the button, the shaddow comes up... I think it could also look a lot better". The reports from his visit: `hands-in-air-perf` 50 frames a second with the tracker at 20 ms a frame (Chrome 159), and `timed-readback`: 104 GPU readbacks on a timer, from MediaPipe's own WebGL context.

- Cause of the missing press: `click()` went to the point between the fingertips on the frame they parted, and that point jumps off the button as the first finger lifts. The press now lands where the fingers last were together. A live check opens a pinch so its middle leaves the button and still counts one click (it fails on the old code).
- The pinch test uses the larger of the palm's length and the knuckles' width (a hand turned to the camera keeps one), measures in 3D with MediaPipe's depth, and with the camera a change has to hold for two frames.
- The tracker runs in a classic worker (`hand-worker.js`, MediaPipe's IIFE bundle), fed one `ImageBitmap` at a time. Measured headless with the fake camera: it started on the GPU route in the worker, ran 143 frames in 30 s at about 168 ms a frame on SwiftShader, and the page's guard counted 1 WebGL context and no readbacks.
- The look: a kitchen in one shader (tiled wall, oak worktop with flour), the recipe on a tablet through a homography that is also its `canvasTransform`, the hand drawn see-through and flour-dusted over its shadow, glowing fingertips, floury fingerprints left by each press, and the camera's view with the tracked points in a corner.

## Third version (23 December, Paul: "It detects my hand I go over the button but it doesn't press it")

Paul was on the PR 218 preview (Chrome 159). His report: 60 frames a second, the tracker on the GPU route in the worker at 11 ms a frame, 156 frames with a result.

- Test with real hands: three photos of thumb and first finger touching (two OK-sign photos from Wikimedia Commons, MediaPipe's own `fist.jpg`) gave a gap of 0.13 to 0.17 of the hand's size; MediaPipe's open-hand test photos gave 0.97 to 1.14. Depth between the two tips was 0.02 to 0.04 of the hand's size.
- Fed as a fake camera (`--use-file-for-fake-video-capture`, open hand and OK sign every 1.5 s, placed so the pinch falls on "Next step"), the pinch went down on `button.next` and was cancelled every time, with no click. Cause: the hand counted as gone 400 ms after the tracker last saw it, and SwiftShader's tracker frame took about 470 ms. Fixed: gone means two tracker frames with no hand (or three frame times), the pinch test runs once per tracker frame, and losing the hand mid pinch lets go and clicks where it was. After the fix the photo pinches advanced the recipe step on every cycle.
- Thresholds loosened to 0.4 and 0.6, and the gap is measured flat (the size stays 3D).
- Not verified: why it failed at 11 ms a frame on Paul's computer. The page now shows the gap, thresholds and outcome under the buttons and sends `hands-in-air-pinch` reports (up to 12 a visit) with the outcome and closest gap.

## Seventh version (24 December, Paul on the phone: "Accuracy is worse now")

Reports from that visit (Android Chrome 161, camera 480 by 640): `hands-in-air-route` "kept the GPU route (GPU 44 ms, CPU 62 ms)"; `hands-in-air-perf` 10 hands a second, 14 pictures a second, 65 ms a frame. All 7 pinches clicked, on button.next (4), label, button.timer and form.recipe (the card's background, gap 0.4). Earlier the same visit landed on div.clockrow.

- So the speed change worked on the phone (tracker 44 to 65 ms, from 74 to 175 ms), and the aim got worse. Cause, not measured: with 10 points a second and no smoothing, the hand jumps, and a pinch lands wherever the point between the fingertips is on the frame the pinch is confirmed, after the hand has moved as the fingers closed.
- Fix: a One Euro filter on the points (min cutoff 1.2 Hz, beta 6, in camera-frame units); an aim lock in `Pincher` (the aim stops following the hand when the gap drops under 0.65, the click goes there, opening past 0.75 frees it); a ring in the shader at the aim (thin, thick when held, a dot while pinched).
- New live check: start closing over a button, finish the pinch 50 px lower over a paragraph; the button gets the click. It fails without the lock.
- Not verified: the aim on the phone.

## Sixth version (24 December, Paul on the phone: "Can we look to speed it up, it's pretty slow on mobile")

His reports from the PR 224 preview on Android Chrome 161 (canvas 1248 by 1860): 52 and 59 pictures a second, tracker 175 and 74 ms a frame on the GPU route in the worker (9 and 35 hands in the first 3 s). The drawing kept up; the tracker didn't.

- The worker times the first 8 frames with a hand on the GPU route. Over 45 ms (median), it starts the CPU route, times 8 more and keeps the faster, closing the other. It reports `hands-in-air-route` with both times. Measured headless (SwiftShader, fake camera with real hand photos): GPU about 470 ms, CPU about 90 ms, kept CPU; pinches still clicked Next on every cycle.
- With the camera on, the scene is drawn only when the tracker returns, not every frame, so the phone's GPU isn't busy with a full-screen shader at 60 frames a second while the GPU route of the tracker runs. Frames go to the worker from `requestVideoFrameCallback()`, one in flight.
- `hands-in-air-perf` now reports hands a second, pictures a second, the route and the camera's size, after 5 s.
- Not verified: the speed on the phone with either route. Not tried: a smaller camera frame (MediaPipe crops and scales the hand itself), drawing the scene at fewer pixels (would need a change to the shared `lib/element-gl.js`).

## Fifth version (24 December, Paul: "you click it once, it still doesn't activate even though it says it has, then it doesn't let you do the next one")

His reports from the PR 224 preview (Chrome 159, tracker 44 to 72 ms a frame): "A pinch on button.next: not clicked: moved 289 px to nothing" (hand size 154 px), "A pinch on button.timer: not clicked: moved 174 px to nothing" (hand 134 px), and one pinch on nothing. The pinch was seen (gaps 0.03 and 0.15), but the hand moved more than its own size while pinched, out of the recipe, before the fingers opened. The readout said "pinching on button.next", which reads as done, while the click waited for the release.

- Fix: the click happens as the fingers meet (`pointerdown`, `pointerup`, `click()` on the control under the pinch). The release only re-arms: the fingers have to open past 0.6 for two tracker frames before the next pinch counts. The readout says "clicked button.next, open your fingers to pinch again" while held, and "ready to pinch" when open.
- The drift rule from PR 224 is gone.
- Paul, after trying it: "it's better - I think the sensetivity to reset (i.e, the amount of distance) is too high". The open threshold went from 0.6 to 0.5 of the hand's size (press stays under 0.4). His pinches reported gaps of 0.02 to 0.28.
- Live checks: a pinch clicks at once, moving the held pinch 125 px and opening adds nothing, half opening (gap 0.44) and closing adds nothing, a full open and new pinch adds one (1, 1, 2, 3); a pinch on a copy of the Next button changes "Step 1 of 5" to "Step 2 of 5" and the next paint event names the drawn element.
- Real photos through the real tracker (fake camera): each OK-sign frame clicked Next once, step 1 to 4 in the run.
- Not verified: Paul's hand on this version.

## Fourth version (24 December, Paul: "I see it saying pinching on button, but then it doesn't click it or update the UI")

The `hands-in-air-pinch` reports from his visits to the PR 218 preview (Chrome 159, tracker 36 ms a frame on the GPU route in the worker) named the cause. 18 pinches: 12 went down on one element and let go over another, 4 clicked, 2 went down on nothing.

| Went down on | Let go over | Closest gap |
|---|---|---|
| button.next | span.clock | 0.11 |
| button.next | button.back | 0.08 |
| button.timer | form.recipe | 0.08 |
| label | input | 0.06 |
| input | label | 0.02 |
| button.back | label | 0.08 |
| span.clock | div.clockrow | 0.21 |

The four that clicked were a label (which ticks its checkbox), `button.back` (on step 1, where Back does nothing) and the card's background twice, so none moved the recipe on a step.

- The pinch was detected every time (gaps far under 0.4). The click needed the release point, followed while pinched, to be over the very element pressed, and a real hand drifts down while pinching. A label and its checkbox also counted as different elements.
- Fix: the click goes to the control it went down on (`label.control` counts as the label) if the release is over the same control or within one hand's size (palm length, in client pixels) of where the pinch started. A longer move counts as a drag and doesn't click. The fingerprint goes where the pinch started.
- New live check: a pinch moved 34 px down off a 44 px button with a 40 px hand still clicks once; a 125 px drag doesn't. It fails on the previous code.
- The reports now carry the drift in pixels and the hand's size, and the readout shows the last three pinches.
- Not verified: Paul's real hand after this change.

## Things that bit

- The first hand shadow was blurred by up to 28 px, which turned the fingers into faint lines and lost the palm. The blur now goes from 1.5 to 10.5 px with the hand's height.
- With the pretend hand and a finger, a press never landed on lift: the cover's `pointerup` dropped the hand before the frame that would let go, so the click fired at the start of the next pinch (found in review). The pinch state is now a `Pincher` with `end('lift')`, which lets go and clicks, and `end('cancel')`, which sends `pointercancel` and doesn't click, for a cancelled touch or a hand the camera loses. A live check pinches, lifts, pinches and cancels.
- A pinch test with one threshold flickers at the edge. It presses below a third of the palm's length and lets go above half.

## Not verified

- Everything with a real hand: how well the landmarker sees a hand held up to the front camera in a kitchen, the tracker's time per frame on the phone (`hands-in-air-perf` reports it after three seconds), and whether pinch is a comfortable gesture at arm's length.
- The tracker's speed in the worker with a real GPU, on the computer and on the phone (`hands-in-air-perf` reports it with the route).
- A route with no library. I didn't build my own hand tracker; MediaPipe's is the one tried.

## For the index

- Presses from camera input reach drawn elements through `elementFromPoint()` and run their handlers, but the events are untrusted and give no user activation.
- MediaPipe's hand landmarker opens its own WebGL context even on its CPU route.

## Open ideas

- Point and dwell instead of pinch, for a hand holding a spoon.
- Two hands: one holds the page still, the other scrolls it.
