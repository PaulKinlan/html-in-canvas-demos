# A prompt box that adds small working apps to a grid (`/prompt-apps/`)

Measured in Chromium 157 (headless shell, software rendering, 412 px wide) on 2026-12-19. Not yet run on the phone.

The idea is the Incard App Store concept, found on Memorabl.es, where you describe a tool and it's made for you. There's no model in this page: the prompt is matched against a few words for each of five apps I wrote, and the page says when nothing matched. The apps, the tiles and the code are mine.

| Question | Result | Notes |
|---|---|---|
| A 200 px box drawn at 100 px | takes taps at its scaled place | Live check: its input is hit at half its layout position, the canvas at the full one. |
| An empty button drawn last at alpha 0 over the small box | takes the tap instead of the input under it | Live check. This is the tile's opener. |
| A tile whose app changes (tea timer running) | repaints on its own | Scripted run: started the timer in the open app, closed it, the tile kept counting. |
| Opening, Start, Escape by mouse and keyboard | app opens at full size, timer starts, Escape sends it back | Scripted run. Focus goes to the app's close button on open and back to the opener on close. |
| No API | prompt and apps as plain HTML |  |

## Things that bit

- At a 520 px canvas the third row of tiles ran off the bottom. I capped the canvas at 440 px wide so the tile size, and with it the height, has a ceiling.

## Not verified

- Using an opened app with a finger on the phone, and the number inputs bringing up the right keyboard.
- Screen reader on the openers ("Open Tea timer") and on apps that are `inert` until opened.

## For the index

- A form drawn at a smaller size keeps working at that size: its hit boxes shrink with the picture. An empty button drawn over it at alpha 0 keeps the tiny controls out of reach until the form is shown full size.
