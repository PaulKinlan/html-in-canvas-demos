# A web page laid out in a room (`/prompt-room/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL), 412 by 900 with touch emulation, with the checks in a hidden copy of the page. Idea 38 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

A small bookshop page is split into eight parts (title, three links, article, sign-up form, opening hours, picture), each an element in the canvas drawn on a plane with `/lib/html3d.js` surfaces. Three rooms built in three.js (study, café, gallery) stand in for generated worlds. Since 23 Dec they have daylight through a window or a skylight with one shadow map, lamps, ACES tone mapping, a small room panorama for reflections, floors, walls and rugs drawn on 2D canvases once, panelled doors, and a frame behind each slot by what it is (gilt frame, cork board, brass plaque, tablet bezel, leather book cover); each comes with the same nine named slots in different places, and one picture frame per room is behind a bookcase, a pillar or a partition, which its description doesn't mention. A plan maps parts to slots. It can come from rules (a part's role against a slot's kind), from the built-in language model (`LanguageModel.prompt()` with a JSON schema whose enums are the real part and slot names), or from JSON typed in. Every plan is checked: the smallest text in each part, in CSS px on this screen, from where you'd stand to use the slot (at least 1.1 m back, far enough that the slot fills 85% of the view), and five rays from there to the part. With the model, the parts that fail go back to it with the reasons, up to twice.

| Question | Result | Detail |
| --- | --- | --- |
| Do the rules give a plan that passes in every room? | yes (measured) | All 8 parts pass in the study, the café and the gallery at 412 by 900. They read only the slot's kind, so they'd pick the hidden frame on a tie; bigger slots go first, which avoids it in these rooms. |
| Do the checks catch a bad plan? | yes (measured) | A plan with the article, the hours and the picture on door signs, the title on the tablet and the form behind the bookcase: at 412 by 900, 5 of 8 fail, four for text (3.6 to 8.9 px, under 9) and the form because 0 of 5 rays reach it. At 1000 by 800 the title on the tablet is big enough, so 4 fail. The check expected 5 on every screen and failed on a desktop before 23 Dec; it now requires the three door-sign parts and the form, and lets the title go either way. The links in the book, board and frame pass, which is right: big text, nothing in the way. |
| Does a ray check agree with a finger? | yes (measured) | Standing at each slot in turn and pressing each part's middle with the pointer set first: 8 of 8 agree with the rays, including the form behind the bookcase, which neither reached. |
| Does the repair loop work? | yes (measured, with a stand-in) | A stand-in for the model that answers with the bad plan and then the rules' plan: the second prompt listed the 5 failures, and the second answer passed. This tests the loop, not a model. |
| Can the built-in model plan the room? | not verified | `LanguageModel.availability()` is "downloadable" in the test browser, and the check doesn't start a download. The button does. |
| Can a part be used by touch once placed? | yes (measured) | Playwright touch taps at 412 px: a tap on the form from across the study walked up to the desk, then a tap on the email field, typing and a tap on Sign up submitted the form. |

## Things that bit

- The checks first measured with the parts where the shown plan had put them, not where the plan being checked put them, so every ray in the repair loop missed. The checks now place the parts for the plan they judge and put the shown plan back afterwards.
- The first stand-in distance was 0.45 m, which put the gallery's close view behind the partition, so the hidden frame looked reachable. 1.1 m is about where a person would stand, and puts the bookcase, pillar and partition in the way.
- At 1.1 m the article in the book was 6.8 px on a phone. The book and the tablet are bigger now (0.9 by 0.62 m and 0.8 by 0.56 m).
- Text size was first worked out from a 16 px body size for every part, which marked the title's 18 px tagline too small in one room and not another. The checks now use each part's smallest computed font size.

- Paul's verdict on the first version of the rooms (plain boxes, one light) was that it needed to look far better. The rebuild kept every slot and every box the checks depend on (the bookcase, the pillar, the partition) where they were, and put new furniture where it can't come between a slot and the place you stand to use it. All three rooms still pass with the rules' plan, and the ray and press check still agrees 8 of 8.
- In review by touch, changing the room kept the camera where it was in the last room, so you could end up facing the side of the café's counter with the caption still naming the desk. A room change now starts at the new room's view. Applying `null` as a plan broke the next room change; a plan must now be a JSON object.

## Not verified

- The built-in model's plans, how often it picks the hidden frame, and whether the repairs fix what it gets wrong. Run "The built-in model" on a device where `LanguageModel` is available, and the last check.
- Anything on the phone: the frame rate (now with a shadow map, up to three lights and textured materials), and whether 9 px from 1.1 m is readable in practice.
- Generated worlds. A world generator would need to hand over a slot list like `SLOT_TEXT` in `rooms.js`; Marble and Genie don't, as far as I know.

## For the index

- 3D/LLM (`/prompt-room/`): a plan placing a page's parts in a 3D room can be checked from the scene alone: the smallest text size from a standing distance and rays to the part. The rays agreed with real presses (8 of 8), and the check feeds a repair loop for a language model. The built-in model itself is not verified (C159 headless, "downloadable").

## Open ideas

- Let the model see the room as an image (the Prompt API takes images) instead of a list of slots, and check whether it notices the bookcase.
- Place a real site's landmarks (header, nav, main, aside, footer) from any page.
- Score plans by how far you walk between parts that link to each other.
