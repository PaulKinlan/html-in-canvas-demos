# The Screen Wake Lock as an owl (`/wake-owl/`)

Added 2026-12-25. A switch asks for a screen wake lock. The owl is awake while the page holds one, and nods off a few seconds after the last touch when it does not.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| What happens when the browser says no? | Headless Chrome refused with `NotAllowedError`. The switch went back to off and the page said so |
| Does the owl wake with the lock? | Yes, with a stand-in for `navigator.wakeLock` |
| Does it notice a lock that's taken away? | Yes, with the stand-in. The switch stayed on and the text changed |
| Does the page ask again when it's back? | Yes, with the stand-in and a `visibilitychange` event sent by hand |
| How fast is it? | About 29 frames a second. 55 on an Android phone (Chrome 161, 25 December 2026) |

## Facts for the index

- Headless Chrome 159 rejects `navigator.wakeLock.request('screen')` with `NotAllowedError`, so a page that uses it needs a stand-in for tests.

## Not verified

- A real lock on a phone: that the screen stays on, and that the browser drops it when the page is hidden.

## Open ideas

- The Idle Detection API, so the owl knows when you've left the room.
