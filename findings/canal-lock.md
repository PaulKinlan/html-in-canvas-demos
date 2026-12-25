# A canal lock run by the Web Locks API (`/canal-lock/`)

Added 2026-12-25. Every boat is a button with its own `navigator.locks.request()`. Narrowboats ask for a shared lock and barges for an exclusive one, and a shader draws the canal.

Measured in the test browser, Chrome 159 headless with software rendering, 2026-12-25, 412 px wide at device scale 2.

| Question | Result |
|---|---|
| Can two boats hold the lock together? | Yes, if both ask for `shared` |
| Does a barge wait for all of them? | Yes. It got the lock after both had let go, and not after one |
| Can a late narrowboat slip past a waiting barge? | No. The order was boat, barge, late boat |
| Does it work between two tabs? | Yes. With a barge going through in one, the other said "Another tab has the lock" and its narrowboat went about 6 seconds later |
| Can a waiting boat give up? | Yes. Tapping it aborts the request and it turns back |
| How fast is it? | 17 frames a second |
| Does the page rest? | Yes, once every boat's gone and the lock's full again |

## Facts for the index

- `navigator.locks.query()` lists locks from every tab of the origin, with a `clientId` for each. A page can find its own `clientId` by taking a lock with a name nobody else has and looking it up.

## Not verified

- Speed on a phone. The page sends `canal-lock-perf` after 2.5 seconds.
- The timer for hidden tabs. In the test browser a tab behind another one isn't hidden.

## Open ideas

- `steal`, as a boat that barges in.
- Boats coming up as well as going down.
