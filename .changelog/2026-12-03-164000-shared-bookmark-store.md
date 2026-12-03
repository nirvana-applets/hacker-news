# Keep saved stories in the shared bookmark store

- Goal: move Saved from the applet's own `hn-bookmarks` servelet to the folder-based bookmark servelet shared by applets, with folders, notes and a filled Save icon, keeping the rest of the app as it was.
- Changes: the service is `library` on the servelet `bookmarks`, namespace `hn`; `servelets/hn-bookmarks` is deleted and the workflows check out `nirvana-applets/bookmark-servelet` at a pinned commit. `src/library.ts` is a new store over the servelet's routes with optimistic saves and one retry on a revision conflict. Categories became folders with counts (limit 200); the Save screen has a 280-character note; Saved searches the store, pages by 30 and shows notes; Home's Save icon is filled for saved stories and opens the editor with Remove; Undo restores the saved time. Home reads saved ids from a local copy so the servelet starts only when it is needed.
- Decisions: 0018 to 0022. Start fresh: nothing is imported from the old store, by the user's choice.
- Verification: journeys H1 to H8 on the emulator, and the bench in the same session state as the old build; see [verification-shared-bookmarks.md](../.specs/verification-shared-bookmarks.md).
- Open: the servelet repository is private and has no default branch; CI needs read access to it.
