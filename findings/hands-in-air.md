# Hands in the air (`/hands-in-air/`)

Idea 36 of the "Ambitious HTML-in-canvas experiences" list. Measured in headless Chromium (the banner reports Chrome/159, software rendering, 412 px wide) on 2026-12-23, with the page's pretend hand and Chromium's fake camera. Not yet tried with a real hand in front of a camera.

| Question | Result | Notes |
|---|---|---|
| Can a press from camera input reach the drawn element under it? | yes | `elementFromPoint()` at the pinch point finds the drawn control (the pretend hand's overlay is set to `pointer-events: none` for the lookup). Tested with the pretend hand: a pinch on Next moved to step 2, a pinch on a checkbox ticked it. |
| Do the control's handlers run as for a tap? | yes | Live check: a drawn button's listeners see `pointerdown`, `pointerup` and `click`, all untrusted. A handler that checks `isTrusted` would ignore them. |
| Does a scripted press give user activation? | no | Live check (expected to fail): `navigator.userActivation.isActive` is false after `click()`. Vibration, full screen, popups, the file picker and starting sound can't be done from a pinch. |
| Does the picture update? | yes | Live check: `click()` on a drawn checkbox raises a paint event that names its label. |
| Can MediaPipe's hand landmarker run beside the page's one WebGL context? | it adds one | With `delegate: 'CPU'` it still made a 640 by 480 WebGL context: the context guard counted 2 active after the camera started. The page's drawing uses one. Loading took the bundle (168 KB), the wasm (13.8 MB) and the model (7.8 MB) from jsDelivr and Google storage. |

## Things that bit

- The first hand shadow was blurred by up to 28 px, which turned the fingers into faint lines and lost the palm. The blur now goes from 1.5 to 10.5 px with the hand's height.
- With the pretend hand and a finger, a press never landed on lift: the cover's `pointerup` dropped the hand before the frame that would let go, so the click fired at the start of the next pinch (found in review). The pinch state is now a `Pincher` with `end('lift')`, which lets go and clicks, and `end('cancel')`, which sends `pointercancel` and doesn't click, for a cancelled touch or a hand the camera loses. A live check pinches, lifts, pinches and cancels.
- A pinch test with one threshold flickers at the edge. It presses below a third of the palm's length and lets go above half.

## Not verified

- Everything with a real hand: how well the landmarker sees a hand held up to the front camera in a kitchen, the tracker's time per frame on the phone (`hands-in-air-perf` reports it after three seconds), and whether pinch is a comfortable gesture at arm's length.
- Whether the second WebGL context costs anything on the phone, where the limit is 8 a tab.
- A route with no library. I didn't build my own hand tracker; MediaPipe's is the one tried.

## For the index

- Presses from camera input reach drawn elements through `elementFromPoint()` and run their handlers, but the events are untrusted and give no user activation.
- MediaPipe's hand landmarker opens its own WebGL context even on its CPU route.

## Open ideas

- Point and dwell instead of pinch, for a hand holding a spoon.
- Two hands: one holds the page still, the other scrolls it.
