# An agent in a 3D room (`/agent-world/`)

Measured in headless Chromium 159.0.8154.112 on 2026-12-23 (software WebGL, 412 by 900), with the checks in a hidden copy of the page. Idea 45 of the "Ambitious HTML-in-canvas experiences" list. Not run on the test phone yet.

Four small forms (lights, thermostat, blind, speaker) are surfaces from `/lib/html3d.js` on the walls of a three.js room, one of them half behind a bookcase. Five tools act on their controls. A tool call walks the camera to the panel, projects a point on the control to the screen, sets that point as the library's pointer (so a panel hidden there has its hit box parked away), and asks `elementFromPoint()`. It acts only if the browser answers with the control, and it acts on the element the browser returned. If the centre is hidden it tries a grid of points over the control, then other places to stand.

| Question | Result | Detail |
| --- | --- | --- |
| Does a tool call land on a control drawn at an angle? | yes (measured) | The thermostat slider, on a side wall, seen from about 60 degrees: its projected centre (205, 502) hit `<input name="temp">`. |
| Does the part of a panel behind the bookcase refuse a press? | yes (measured) | The projected centre of the station menu, covered by the bookcase, hit the canvas. |
| Can the agent get round the bookcase and use the hidden control? | yes (measured) | `choose_station` stepped once to a second spot, found an edge point of the menu that the hit test agreed on, and set it to "Rain on glass". |
| Does a routine of tool calls leave the room as asked? | yes (measured) | "Movie night" through the word matcher: 6 calls, all controls in the asked state. |
| Is the built-in model ready to plan? | no (measured) | `LanguageModel.availability()` is "downloadable" headless. The page plans with a pattern matcher and labels it. |
| Is WebMCP there to offer the tools to the browser's agent? | no (measured) | `navigator.modelContext` is missing. |

## Things that bit

- On a 412 px wide phone the side walls are off screen from the middle of the room, so the agent walks to each panel before it looks for a point. That turned out to be the more interesting thing to watch anyway.
- The first version of the reach test used only the centre of each control. The station menu is never fully visible from the spots I picked, so it has to try edges; the log says when it did.
- A check passed in a `why:` string with an apostrophe in single quotes broke the whole module and the checks just hung. `node --check` the file.

## Not verified

- The frame rate on the phone, and walking and tapping the panels by touch.
- Planning with the built-in model (Prompt API with a JSON schema of the tools): it needs a browser where `LanguageModel.availability()` is "available".
- WebMCP registration and a browser agent calling the tools: needs a Chrome with `navigator.modelContext`.

## For the index

- 3D (`/agent-world/`): an agent can use HTML controls in a 3D room through the browser's own hit test. Projecting a point on the control and asking `elementFromPoint()` (with the surfaces' pointer set there so occluded hit boxes are parked) both finds visible parts of a half-hidden control and refuses the hidden ones (C159).

## Open ideas

- Let the model see the room: send a screenshot of the canvas to a multimodal model and have it name the point to press, then compare that with the projected point.
- Two agents in the same room, each with their own pointer.
