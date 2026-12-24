# Dew on a spider's web (`/dew-web/`)

Added 2026-12-24. Live text is thousands of drops on a web made of springs.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-24, 412 px wide.

| Question | Result |
|---|---|
| Can live text hang on something that moves? | Yes. Each drop remembers its thread and how far along it is, so it goes where the thread goes |
| Can you read it? | With the turns of the web 6.6 px apart, down to about 98 px type. Smaller letters had too few drops in each stroke, so the web is spun finer when the type shrinks, down to 4.1 px |
| Do the drops come off? | Yes, when the thread goes too fast for them. A new one starts to grow after 0.5 to 2.1 s |
| What if the words are too long? | The type gets smaller, down to 58 px, and past that the page says that the end is hidden |
| How fast is it? | 14.5 frames a second in the test browser at scale 3. 60 paints a second on a Chrome 159 device, at 960 px wide, 2026-12-24 |
| Does it stop? | Yes, 45 s after the last input. 0 frames drawn at rest |

## Facts for the index

- A drop looks like glass when it shows a small blurred picture of what's behind it, upside down.

## Not verified

- Speed on a phone. The page sends `dew-web-perf` after 2.5 seconds.

## Open ideas

- Something for the spider to catch.
- Frost, when the page is cold.
