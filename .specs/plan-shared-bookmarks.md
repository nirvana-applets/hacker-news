# Plan: Hacker News on the shared bookmark store

Problem ID: shared-bookmarks-and-ai
Problem: One folder-based bookmark store for every applet, and an X applet built around it
Spirit animal: 🦫 Beaver

Branch `feat/shared-bookmarks-and-ai`, from `develop`. Commit locally; never push. The applet keeps its id `hn-bookmarks` and its name **Hacker News**.

The interface stays as it is. This plan changes where saved stories are kept and adds four small things. Do the steps in order; where a step says **stop and report**, do not improvise.

Related documents:

- The servelet contract: `applets/servelets/README.md` (repository `nirvana-applets/bookmark-servelet`) and its build plan `applets/servelets/.specs/plan-bookmarks-servelet.md`. The servelet must be built first.
- The X plan, which uses the same servelet: `applets/xlet/.specs/plan-shared-bookmarks-and-ai.md`.

## 1. What changes for the user

| Today | After |
| --- | --- |
| Saved stories with categories, kept by the applet's own servelet `hn-bookmarks` | The same screens, kept by the shared servelet `bookmarks` under the namespace `hn` |
| The Save icon on a story row is always an outline | It is filled when the story is saved |
| Chips All, Uncategorized, then the categories | Chips **All**, **Unfiled**, then the folders, each with its count |
| Search in Saved matches titles the applet has loaded | Search runs in the store and matches title, submitter, site, note and folder name |
| No notes | A private note of up to 280 characters on a saved story |
| "Categories" | "Folders", the word the X applet uses. Only labels change |

Nothing else moves: the tabs (Home, Search, Post, Saved, Me), the feed, the item screen, the theme and the Save screen keep their layout.

### Confirmed by the developer

| Question | Answer |
| --- | --- |
| Branch | `feat/shared-bookmarks-and-ai`; nothing pushed |
| Stories saved with the old servelet | Not imported. Saved starts empty, and the old servelet is removed in this work |
| Verification | On an emulator only. Never use a physical phone, even if one is attached |

### Assumptions, each cheap to reverse

1. "Categories" becomes "Folders" in labels, to match the store and the X applet. To keep the old word, change the labels back; no code depends on it.
2. The limit of 50 categories goes; the store allows 200 folders.
3. Notes are added because the store has them and the Save screen has room for one field. Remove the field to leave them out.
4. Export, comment bookmarks and an assistant are not part of this work.

## 2. Decisions

Record each in `.specs/decisions.md`, numbered from 0018, before the code that depends on it.

1. **Service.** `service.json` becomes `{ "serviceId": "library", "runtime": "local", "servelet": "bookmarks" }`, and `applet.json`'s `capabilities.services` entry becomes `{ "id": "library", "config": "service.json" }`. The service id is new so that the store starts with an empty database; the old database file stays on a device that had the old version until the user clears the applet's data. This replaces decision 0015 in part: the servelet is still local, but it is the shared one.
2. **Servelets directory.** `hacker-news/servelets/` is deleted. The shared repository is cloned at `applets/servelets`, the nearest ancestor `servelets/` directory. Elsewhere, set `LET_SERVELETS_DIR` or pass `--servelets`.
3. **Namespace** `hn`, label `Hacker News`. Hacker News has one library on the phone whatever account is signed in, as today.
4. **Item id**: the Hacker News item id as a decimal string, the value `bookmarkKey` returns today if that is the bare id. If `bookmarkKey` adds a prefix, drop the prefix.
5. **Removing with Undo** (decision 0014) stays: Undo saves the story again with its old `savedAtMs`, folders and note.

## 3. Rules while working

- Read first: `runtime/AGENTS.md`, `let/factory/applets/AGENTS.md` and its guides `rules.md`, `native-feel.md`, `patterns.md`, `verification.md`, `sdk-reference.md`, then this applet's `AGENTS.md`, `.specs/current.md` and `.specs/decisions.md`.
- Do not create or change test files. `npm test` must still pass; if a change breaks `test/adapter.test.mjs`, the change is wrong, not the test.
- Do not change `version` in `package.json` and do not publish.
- Do not change Let, Genesis or the servelet. If the servelet lacks something, stop and report.
- After each step run, from `applets/hacker-news`: `npm run typecheck`, `npm run check` and `npm test`.
- Commits in the workspace format, for example `feat/(library): keep saved stories in the shared store`.
- Emulator: `Genesis_Verify_API_37` (or `_<n>`), found with `device_list` and opened with `device_open`; drive it only through the command `device_open` returns. Install with `npx genesis-applet dev install . --device <serial> --application app.nirvana.genesis.dev`; the receipt must show the new revision as `current`. If no emulator can be started, stop and report. Saving needs no Hacker News sign-in.
- During checks do not vote, comment or submit on Hacker News.

## 4. Data

The snapshot the applet writes; the servelet stores it unread:

```ts
export type StorySnapshot = {
  v: 1;
  kind: "hn.story";
  itemId: number;
  discussionUrl: string;   // https://news.ycombinator.com/item?id=<itemId>
  articleUrl: string;      // "" for a text post
  title: string;
  submitter: string;
  truncated: boolean;
  capturedAtMs: number;
};
```

This is today's `StorySnapshot` with `v` and `kind` added. The bookmark's `url` is `discussionUrl`. `searchText` is `` `${title} ${submitter} ${host of articleUrl}` ``.

## 5. Steps

1. **Switch the service.**
   - `git rm -r servelets`. Edit `service.json` and `applet.json` as decision 1 says.
   - In `.github/workflows/genesis-check.yml` and `genesis-release.yml`, fill in the commented `with:` block (`servelets-repository: nirvana-applets/bookmark-servelet`, `servelets-ref: <full sha>`, `go-version: <exact version>`) and leave it commented, with one line saying the repository is private and CI needs it public or a token first.
   - Compare `package.json` with `applets/xlet/package.json`: if `npm run check` fails because `@nirvanacp/applet-tools` is missing from `devDependencies`, add it at the version `xlet` uses and run `npm install`. Change nothing else there.
   - Done when `npm run check` finds the servelet `bookmarks`.

2. **Rewrite `src/library.ts`** on the new routes. Keep the names the screens import, so the screens change little.
   - Remove `serviceStorage`, `BookmarkRepository`, `CategoryRepository` and `useRepositories` (the document-storage layer over `POST /v1/documents`).
   - `request`: `genesis.services.request("library", path, { method, body })`. A non-2xx answer throws `GenesisError` with `CONFLICT` for a 409 and `SERVICE_FAILURE` otherwise, carrying the servelet's message, as the file does today.
   - `const NS = "hn"` and `const BASE = "/v1/namespaces/hn"`.
   - A module-level store read with `useSyncExternalStore`: `{ status, folders, counts, savedIds: Set<string> }`.
   - `useLibrary()`: on first use `PUT /v1/namespaces/hn` with `{ "label": "Hacker News" }`, then `GET /v1/namespaces/hn` and every page of `bookmark-ids`. Reload on resume. Returns the store, `isSaved(itemId)` and the actions.
   - Actions, each optimistic (change the store, call, roll back with a toast on failure): `save(story, folderIds?, note?)` (`PUT bookmarks/{id}` with `revision: null`), `remove(itemId)` (`GET`, then `DELETE` with the revision; returns the bookmark for Undo), `setFolders`, `setNote`, `createFolder(name)` with `crypto.randomUUID()`, `renameFolder`, `deleteFolder`.
   - `listSaved({ folder, q, after })`: `GET bookmarks` with `limit=30`.
   - `snapshotOf(story)` adds `v: 1` and `kind: "hn.story"`. `categoryName` validation becomes `folderName`: 1 to 80 code points after trimming.
   - On `409 REVISION_CONFLICT`: reload the record, retry once, then show "This changed elsewhere. Try again."
   - Done when `npm run typecheck` passes after step 3.

3. **Screens**, keeping each layout.
   - `src/screens/saved.tsx`: chips **All (n)**, **Unfiled (n)** and the folders with counts from the store. The list comes from `listSaved`, with the next page asked for when the last 10 rows come near; keep `VirtualList` above 50 rows. The search field calls `listSaved` with `q` after 200 ms without typing. A row shows its note under the title when it has one. Keep remove with Undo.
   - `src/screens/save.tsx`: the same pushed screen. It lists the folders with check marks from the store, creates a folder inline, and gains one field **Note** with a 280 counter. Saving with no folder ticked is allowed and leaves the story in Unfiled.
   - `src/screens/categories.tsx`: the same screen with the title "Folders": rename, delete. Deleting asks "Delete folder? Its stories stay in Saved."
   - `src/screens/story.tsx` (or the file that holds `StoryRow`): the Save icon is filled when `isSaved(String(itemId))`. A tap on an outline icon opens the Save screen as today. A tap on a filled icon opens the Save screen for that story with its folders and note loaded, and a **Remove** button.
   - Labels: every user-facing "category" or "categories" becomes "folder" or "folders". Keep file names, the screen id `categories` and `OVERLAY_SCREENS` as they are.
   - Add a filled bookmark icon to the applet's icon set if it has only the outline.
   - States stay different from one another: skeleton while loading, "Nothing saved yet" for an empty library, "No stories in this folder", "No results", and a retry row for a failure.

4. **Records.** Update `.specs/current.md` (service, servelet, namespace, labels, limits), `README.md` (operator setup: clone `nirvana-applets/bookmark-servelet` as the servelets directory, or set `LET_SERVELETS_DIR`), write `.specs/verification-shared-bookmarks.md` and the change record in `.changelog/`.

5. **Verify** on the emulator, then commit.

## 6. Verification journeys

| Id | Journey | Expect |
| --- | --- | --- |
| H1 | Save a story from Home with no folder | Its icon is filled on Home at once; it is first in Saved → All and in Unfiled |
| H2 | Save a second story into a new folder "Test" with a note | It is under Test, not under Unfiled; the note shows on its row; the chip shows 1 |
| H3 | Search Saved for a word of a title, the submitter, the site, the note, and "test" | Each finds the right story |
| H4 | Tap a filled icon; untick the folder; Save | The story moves to Unfiled |
| H5 | Remove a story; Undo | It returns to the same place with its folder and note |
| H6 | Rename the folder; delete it | The story stays in Saved and is under Unfiled |
| H7 | Close and reopen the app; open Saved in flight mode | Saved stories are there both times |
| H8 | Every tab and Back from each | Nothing else changed: compare with screenshots taken before step 1 |

Also:

- Take screenshots of every screen before step 1 and after step 5; apart from the changes of section 1, they match.
- The Save icon fills in the same frame as the save. A library request takes under 100 ms in the debug log.
- From `runtime/`, run `node android/tools/bench.mjs --device <serial> --applet hn-bookmarks --scenario idle`, then `cold`, then `journey`, before step 1 and after step 5. No number is worse by more than 10 %.
- `npm run check` prints no size warning.

## 7. Acceptance

1. The applet is named Hacker News and looks as it did, apart from section 1.
2. Saved stories, folders and notes live only in the shared servelet under `hn`; the applet has no servelet code of its own.
3. Every journey of section 6 is verified on an emulator, or reported as blocked with its reason.
4. Deleting a folder never deletes a saved story.

## 8. Adding the next applet to the store

What this applet did is the whole recipe: choose a namespace id, add it to the table in the servelet repository's README, point `service.json` at the servelet `bookmarks` with the service id `library`, call `PUT /v1/namespaces/<id>` once, write the applet's own snapshot type with a `kind` and a `v`, and use the routes. The servelet needs no change.
