# Frost on a window with a form painted on it (`/frost/`)

Added 2026-12-23. A form painted in gold on a shop window. Frost spreads in from the frame and on the paint, drawn as six-armed crystals with branches. Breath (a button or the microphone) or a finger melts it, and it grows back.

Measured in the test browser, Chromium 157 headless with software rendering (SwiftShader), 2026-12-23, 412 px wide (C157), unless a row says otherwise.

| Question | Result |
|---|---|
| Is the picture's alpha enough for a cold map? | Yes. The frost front starts by itself only against the frame and on the paint, and stops where the glass is warmer than a threshold. After 2,700 steps 39,323 of 60,800 cells were frozen and the middle of the window was clear apart from the letters |
| Does breath melt it, and does it come back? | Yes. In a circle of 40 cells round the mouth, 514 cells were frozen before one breath, 0 after 3 s, and 511 again 1,800 steps later. Over the whole window 39,323 went to 23,199 and back to 37,160 |
| Do the controls work under the frost? | Yes. With the field frosted over, a click on it focused it and typing put "Holly" in it, and a click on the button breathed on the glass |
| Can the needles themselves be simulated, cell by cell? | Not well. Two tries: a frozen cell kept the direction of its crystal and empty cells along one of six directions froze next. The first made a maze over the whole window. With growth only from tips it made short scratches, because tips from many seeds ran into each other. I swapped it for a simulated front and crystals drawn by the shader |
| How fast is it on a phone? | Reported by the page's speed report from Android Chrome 161, 2026-12-23: 34 paints a second at 1248 by 1920 device pixels, slowest frame 119 ms, 1.0 ms of script a frame. So the cost is in the shader passes |
| Does rubbing work everywhere on the glass? | Not at first. Checked by another session with touch emulation in Chromium 159 at scale 3: a 110 px vertical rub that started on the heading, or beside the controls, scrolled the page 95 px. Now a finger that holds still for 220 ms before moving rubs, because the page cancels its first move; a quick swipe still scrolls |
| Does the microphone hear a breath? | Not at first. Paul reported on 2026-12-23 that breathing did nothing on Android Chrome 161. The first version wanted an RMS over 0.05. With a recording played as the microphone (a room at 0.0015, then 2 s of noise ten times louder, at 0.015), it added no warmth at all. The new version learns the room's level and takes 8 dB above it for 0.1 s as a breath: the same recording cleared all 247 frozen cells of the 1,600 round the mouth within a second. Speech and other sudden noise count as breath too. The `AudioContext` is now made before the permission prompt and resumed if it's suspended |
| Does blowing clear the window once the level is right? | Paul reported on 2026-12-23, from a computer (Chrome 159, new version live, 59 paints a second), that blowing still didn't defrost it. The page didn't report the microphone then, so I can't tell which it was: the microphone was a tick box whose label frosted over, so it may not have been on. A second possible cause was in the code: a microphone that sends exact silence until you make a noise had its first breath learned as the room. The tick box is now a button kept clear of frost, the first room level is capped at 0.01, a longer blow clears a wider patch, and a `frost-mic` report gives the levels after 12 s |
| Does a long heading cover the field? | It did: five lines made it 384 px tall. It now gets smaller as lines are added, down to 22 px |
| Do the dice rolls have seams? | No, in plain script: the whole-number roll used by the shader has mean 0.500 over 40,000 cells and no step between neighbouring columns over 0.12 (live check). On a phone GPU: not verified |

## Things that bit

- A cell that was seeded needs to keep freezing on the next steps. My first version only let a cell freeze while it had a frozen neighbour or won the seed roll that step, so seeds never got past 0.3 and nothing ever showed.
- The test browser runs about 25 to 40 steps a second here, not 90, so I grew frost for screenshots with a hook (`__frost.grow(n)`) that runs up to 40 extra steps a frame.

## Not verified

- The hold-then-rub on a real phone. Emulated touch only.
- The new breath detection with a real breath, on a phone or a laptop. Checked with recordings only: a quiet room, and a microphone that sends exact silence until the breath.
- That the first failure on the phone was the fixed level. The recording below fails the same way, but nothing on the phone reported its microphone level.
- That a quick swipe on the glass still scrolls the page. In a slow test browser the first move was cancelled even with no hold.

## Open ideas

- Frost that grows over the field while you're typing in it, and clears round the caret.

## For the index

- Simulation: a form's picture alpha works as the cold map for a growth front, and an edit takes effect at the next paint event (C157).
