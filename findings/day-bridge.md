# Two cities on a time ruler (`/day-bridge/`)

Inspired by [Paired Time Cards by 60fps](https://60fps.design/snippets/paired-time-cards-ruler-drag-interaction). Measured on 14 December 2026 in headless Chromium 156.0.8078.79 with CanvasDrawElement and experimental web platform features enabled. Playwright used 412 × 915 at emulated scale 2.625 and 1280 × 915 at scale 1, in that order. WebGL used SwiftShader.

| Check | Result | Reason |
| --- | --- | --- |
| How far does a quarter-width drag move the meeting? | A left drag took 14:00 UTC to 14:45. | One width spans twelve quarter hours. |
| Can the two cities have different dates? | At 20:00 UTC on 14 December, Tokyo was at 05:00 on 15 December. Kolkata was at 01:30. | Both clocks format the same timestamp. |
| Which offices overlap? | London and New York were open at 14:00 UTC on 14 December. Find overlap wrapped from the last quarter hour to 13:00 UTC on 14 July. London and Tokyo had no shared office hour on 14 December. | I checked all four quarters in each city, using the time zone rules for the selected date. |
| Can I reverse the ruler bend? | 48,413 and 7,281 pixels changed by more than eight red levels on the test stripes. Restoring the settings restored each byte. | The range position determines which ticks fill the centre. |

## Things that bit

Midnight can belong to a different date on each card. I label the date input and the ruler in UTC and print the local dates on the cards.

## Not verified

Physical Android touch input and rendering speed. Repeat the drags on a phone and compare the live checks.

## Open idea

Allow different office hours for each city.
