# A table that's the pattern for a loom (`/loom-table/`)

Added 2026-12-25. An 8 by 8 table of checkboxes drives a loom that weaves cloth a row at a time.

Measured in the test browser, Chromium 157 headless with software rendering, 2026-12-25, 412 px wide.

| Question | Result |
|---|---|
| Can a table be edited while something runs down it? | Yes. Each pass reads its row when it finishes, and cloth that's already made keeps its old pattern |
| Can you fill in several boxes with one drag? | Yes. A touch drag along row 1 ticked all eight |
| Does it say when a pattern won't hold? | Yes, for rows. It doesn't look at columns that you've changed by hand |
| How fast is it? | About 17 frames a second at scale 3 |
| Does the page rest? | Yes, 25 seconds after it starts or 90 seconds after the last change. 0 frames drawn at rest |
| With reduced motion? | It doesn't start by itself, and One row adds a row with no movement |

## Facts for the index

- A small texture with one row for each pass is enough to keep a history that later edits can't change.

## Not verified

- Speed on a phone. The page sends `loom-table-perf` after 2.5 seconds.

## Open ideas

- Copy the table as a weaving file.
- A bigger draft, with threading and treadles in tables of their own.
