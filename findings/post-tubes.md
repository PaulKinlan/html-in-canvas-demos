# A pneumatic post run by the browser scheduler (`/post-tubes/`)

Added 2026-12-25. Eight letters are eight tasks given to `scheduler.postTask()`. They go up a glass tube in the order the browser ran them.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Do urgent tasks jump the queue? | Yes. Posted as background, background, visible, visible, blocking, blocking, they ran 5, 6, 3, 4, 1, 2 |
| Can a waiting task be made urgent? | Yes, with `setPriority()` |
| Can one be called back? | Yes. `abort()` stopped it and the promise failed with `AbortError` |
| Does the page rest? | Yes, 0 frames in 0.7 seconds after the last letter landed |
| How fast is it? | About 19 frames a second with letters in the tube, and 25 at 320 px wide |

## Facts for the index

- A half-float texture has too few steps to hold distances of 1,000 px smoothly. Store which piece a pixel's in and work out the distance in the shader.

## Not verified

- Speed on a phone. The page sends `post-tubes-perf`.

## Open ideas

- Tasks that take real time, so a letter posted late can overtake ones still waiting.
- `scheduler.yield()`, as a capsule that pulls over to let another by.
