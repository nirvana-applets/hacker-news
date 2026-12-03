# Verification: shared bookmark store

Plan: [plan-shared-bookmarks.md](plan-shared-bookmarks.md). Decisions 0018 to 0022.

Checked on 2026-12-03 on the emulator Genesis_Verify_API_37 (Android 17), with the Genesis debug build (`app.nirvana.genesis`), the servelet from `nirvana-applets/bookmark-servelet` at a44fb5ac1f0d486b3e4e743636860c4a9c2fdbba, and no HN account. Nothing was voted, posted or commented on Hacker News.

## Journeys

| Id | Result | What was seen |
| --- | --- | --- |
| H1 | Pass | Saved "Anatomy of an AI Kill Chain" with no folder; Home's icon read "Saved, edit or remove" at once; first in All and in Unfiled |
| H2 | Pass | Saved a second story into a new folder "Test" with a note; chips All 2, Unfiled 1, Test 1; the note showed on its row |
| H3 | Pass | Searches for a title word ("kill"), the submitter ("intunderflow"), the site ("airwars.org"), the note ("migration") and "test" each found the right story; "zzznomatch" showed "No results" |
| H4 | Pass | A filled icon opened "Edit saved story" with Test ticked, the note and Remove; unticking moved it to Unfiled (Test 0) |
| H5 | Pass | Remove, then Undo: the story returned to its place with its folder and note |
| H6 | Pass | Renamed Test to Reading ("Folder renamed"), then deleted it ("Deleted “Reading”", "0 of 200 folders"); both stories stayed, chips All 2, Unfiled 2 |
| H7 | Pass | After a force stop and restart, Home's icons and Saved showed both stories; in airplane mode Saved and the edit screen still loaded |
| H8 | Pass | Home, Search, Post, Me and Saved each opened; Back returned to Home. Post and Me are unchanged by this work |

Screenshots before step 1 were not kept, so H8 was compared by eye against the Home and tab layouts, which have no changes outside the plan's section 1.

## Speed

From `runtime/`, `node android/tools/bench.mjs --device emulator-5554 --applet hn-bookmarks --package app.nirvana.genesis`. The first "before" run was taken before the Post and Me pages had been opened; once they had, Genesis restores them at each start, so the old build was measured again in the same session state.

| Scenario | Old build, same session | New build |
| --- | --- | --- |
| Cold start | 3961 ms, app 1024 ms/s, PSS 142 MB | 2771 ms, app 1274 ms/s, PSS 141 MB |
| Idle (settled) | app 1 ms/s, PSS 138 MB | app 2 ms/s, PSS 136 MB |

CPU during a cold start is a rate over a window of 3 to 4 s and varies by about 20 % between runs of one build. The first new build filled Home's icons from the store, which started the servelet's WebAssembly runtime at every launch: native heap 78 MB against 24 MB and idle PSS 195 MB. Decision-0022 fixed it with a local copy of the saved ids. The journey scenario was not run.

Library requests in the perf log: the first after a start took 311 ms while the module opened; later ones took 63 to 82 ms.

## Not checked

- A phone. Dark theme. A library of more than 50 stories (the virtual list) and paging past 30.
- A conflict from a second writer; nothing else writes the store on one device.
