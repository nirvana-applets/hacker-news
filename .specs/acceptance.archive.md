# Historical comparison and acceptance ledger

Read [the current specification](current.md) for development. Earlier routes, source paths, version pins and commands below describe the comparison builds. Keep pending cases open until paired evidence exists.

## Current application

Build the independent Kotlin project in [android](../android) using [the local verifier](../tools/verify.mjs). Standalone uses provider-embedded. Experimental Lite uses provider-shared, which connects to the Moksha app, and has a separate Android identity. Both are named Hacker News and only the Lite icon has a Moksha badge (decision-0055). Developer builds add "(Dev)" to the name, and Moksha can hide the badge (decision-0057). Both share the same Compose screens, website adapter and fixture tests. The primary context owns the website session. Search has its own lazy context. Saved uses the embedded bookmarks module. The acceptance ledger below compares the 0.6.1 reference with 0.7.0. Use the reference commit to resolve historical source links.

## Reference identity

- Name Hacker News, applet id `hn-bookmarks`, origins `https://news.ycombinator.com` and HN's search site `https://hn.algolia.com`.
- One context, `primary` (start URL `/`). The page module is [src/page/module.ts](../src/page/module.ts) (decisions 0009, 0025 and 0027): its `start` reads each page once and publishes it as feeds ([src/page](../src/page), names in [src/shared/feeds.ts](../src/shared/feeds.ts)), and its commands act through HN's own links and forms; [src/page.ts](../src/page.ts) adds the adapter's DOM readers to it for the tests only. The data layer ([src/data](../src/data)) holds the feeds as stores, the Post draft and the write actions, with no UI framework; the React UI ([src/view/react.tsx](../src/view/react.tsx), the seam in [src/view/renderer.ts](../src/view/renderer.ts)) reads only the data layer and the router. The router uses the route table in [src/routes.ts](../src/routes.ts) and the presentation rule in [src/data/presentation.ts](../src/data/presentation.ts). Post and Me are applet screens over `primary` (decision-0024).
- Launcher: `shell.icon` [assets/icon.png](../assets/icon.png), Y Combinator's favicon tile, full bleed (decision-0035), and an app drawer entry in the Hacklet APK (decision-0010). Each opening runs in the applet's own window with its own Recents card.
- Screens: route screens `feed`, `results`, `item`, `user` and `info` (and `post` and `me` for HN's `/submit`, `/r` and `/news?account=1` URLs); overlay screens `post`, `saved`, `me`, `settings`, `reader`, `reply`, `categories` and `save`. Old `search` overlays redirect to results. Service: `library`, used by Saved, Folders (the `categories` screen) and Save, and by Home only when it has no local copy of the saved ids; it runs on the phone as the shared `bookmarks` servelet under the namespace `hn` ([service.json](../service.json), decisions 0018 to 0022).
- Version 0.6.1. Manifest schema 6, protocol 3, adapter API 1 and Hacklet kit 0.0.5. The [manifest](../applet.json) is the authority for origins and contexts; [src/routes.ts](../src/routes.ts) is the authority for routes. The manifest's `build` section names the UI entry ([src/main.tsx](../src/main.tsx)) and the page module ([src/page/module.ts](../src/page/module.ts)); the bundled manifest leaves it out.
- Release build 0.6.1 in `published/` uses the Hacklet 0.0.5 SDK and tools.

## Product scope

One Hacker News app with four tabs, Home, Search, Saved and Me. The Home + opens Post. Preserve the feeds, discussions with collapsible comment branches, profiles, HN's information pages, search of stories and comments, upvoting, posting through HN's submit form, and the Saved library with folders and notes.

Data authority: HN owns accounts, stories, comments, votes and submissions. The `library` service owns saved stories, folders and notes; it is the shared `bookmarks` servelet running locally, whose SQLite database lives in Hacklet's private storage on the phone and is deleted with the applet or Clear data (decisions 0015, 0018). The applet's local storage holds a copy of the saved item ids for Home's icons (decision-0022). Website cookies never authenticate the service.

Search reads the live Algolia site. See the implementation and limits below and decisions 0039–0048.

## Defaults and overrides

| Rule id | Current choice | Origin and reason | Decision |
| --- | --- | --- | --- |
| default-platform-menu | Shell menu button, accent `#c53f05` (Light), icon: Y Combinator's favicon tile, full bleed (decision-0035); every screen header pads its right side by `--menu-corner` (60px) so the button's corner stays clear | Factory default; layout by the agent | decision-0003, decision-0012, decision-0034 |
| default-primary-navigation | One bottom tab bar, shown on tab roots only (Home feeds, Search results, Saved, Me). Pushed screens have a Back control and Android Back returns; reselecting the active tab returns it to its start or scrolls to the top | Factory default and design guide | decision-0001, decision-0012 |
| default-pending-skeletons | Neutral, content-shaped skeletons, one per destination, that fade in after 120 ms and breathe with one opacity animation (still under reduced motion) | Factory default; kit motion by the agent | decision-0011 |
| default-compact-website-cue | External-link icon on every control that opens the website: story titles (after the title), reply, Add a comment, Open the other N comments on the website, Sign in to comment, View website | Factory default | decision-0013 |
| default-theme-and-layout | Light by default, Solarized with Auto, Light and Dark modes, Lights out with black backgrounds, and Dimmed with slate surfaces. Roboto Medium story titles at 0.9375rem, wrapping metadata, separate comment rail | User references | decision-0049 |
| Saved editor | A `save` screen in the stack instead of a sheet, so Android Back closes it; Remove is immediate with Undo | Agent choice for SDK 0.0; removal by the agent | decision-0004, decision-0014 |

## Routes

Routes match in the order of [src/routes.ts](../src/routes.ts); the first match wins. The page column names the old adapter page whose readers the route uses; each route's `ready` reader is `ready.hn`, `ready.item` (item and user: HN's layout or its bare "No such" page), `ready.info`, `ready.submit` or `ready.search`.

| Route id | Example URL | Page and screen | Loading, empty, sign-in and error | Back | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| search | `https://hn.algolia.com/?query=rust&type=story&sort=byPopularity&page=0` | `search`, `results` (context `primary`) | Results skeleton; "No results" with Search comments once the results reader has read a settled page; load error; stale copy with inline error | Context history; filters replace, Next page pushes | implemented | device |
| account | `/news?account=1` | `account`, `me` | Skeleton; HN's login page when signed out (the page requires an account); error | Context history | implemented | device (2026-11-12), adapter tests |
| home, news | `/`, `/news?p=2` | `feed` | Skeleton; empty notice; load error with website button; stale copy with inline error | Context history | implemented | device, adapter tests |
| newest, front, newcomments, ask, show, shownew, asknew, jobs, best, active, from | `/newest`, `/newcomments`, `/from?site=example.com` | `feed` (stories, or comments on `/newcomments`) | As Home | Context history | implemented | device (chips), adapter tests |
| submitted, threads, favorites | `/submitted?id=pg` | `feed` | As Home | Context history | implemented | static |
| hidden, upvoted | `/upvoted?id=<own name>` | `private-feed`, `feed` | As Home; HN's login page when signed out, including the bare login page HN serves once the session has ended (the `account` reader answers signed out there) | Context history | implemented | device (Upvoted) |
| item | `/item?id=1` | `item` | Discussion skeleton; error; "Sign in to comment" when signed out; "No comments yet" only once the comments reader has read the page; the thread in parts of up to 200 comments that fit one publish, the first shown and the next on Load more comments, then "Open the other N comments on the website" past 12 parts (decisions 0008, 0029 and 0030); "No such item" on HN's bare answer | Context history | implemented | device (1,105-comment thread), adapter tests |
| user | `/user?id=pg` | `user` | Skeleton; "No such user" once the profile feed has read HN's bare answer; error | Context history | implemented | device, adapter tests |
| formatdoc, faq, guidelines, lists, leaders | `/newsguidelines.html`, `/newsfaq.html`, `/lists` | `info` | Skeleton; error | Context history | implemented | device (Guidelines), adapter tests |
| submit | `/submit` | `submit`, `post` | Fallback: the applet's draft form when the context reaches HN's form (decision-0024); HN's login page when signed out | Context history | implemented | device (form, guard, before the draft moved to the applet), adapter tests |
| submit-result | `/r` | `submit`, `post` (requires an account) | HN's message above the form after a rejection | Context history | implemented, not exercised | adapter tests |
| Other HN URLs | `/login`, `/reply?id=1` | Website, same context | HN's page | Context history | platform behavior | |
| Other origins | article links | Website, same context (external) | | Context history | platform behavior | |

## Interactions

| Screen and control | Result | Action, route or website | Pending and failure | Status | Evidence |
| --- | --- | --- | --- | --- | --- |
| Home tab | Select the context; reselecting returns it to its start page | `select("primary")` | | implemented | device |
| Saved and Me tabs | Open the screen as the overlay root | `navigate({ screen, mode: "root" })` | | implemented | device (Search, Saved); static (Post, Me) |
| Search field (Search tab or results) | Show results in Home's context | `navigate({ url, context: "primary" })` from the tab; `mode: "replace"` from results | Skeleton while searching | implemented | device |
| Results: eight types, Popularity or Date and six periods including custom dates | Replace the search | `navigate({ url, mode: "replace" })` | | implemented | device |
| Results: numbered pages and arrows | The next page of results | `navigate({ url })` | Disabled while pending | implemented | device |
| Results: story or comment links | Open the discussion, article, profile or parent | `navigate({ url })` | | implemented | device (discussion, Back keeps scroll) |
| Feed chips (Top, New, Best, Ask, Show, Jobs, Past, Comments) | Replace the Home page with that list | `navigate({ url, mode: "replace" })` | | implemented | device |
| Story title, comments, user | Open article, discussion or profile | `navigate({ url })` | | implemented | device |
| Save (swipe left, long press, or tap the saved label) | Open the Save editor with a snapshot of the story; for a saved story, with its folders, note and Remove | `navigate({ screen: "save" })` | | implemented | device (running service) |
| Upvote and unvote (stories and comments, signed in only) | Vote on HN | `setVoted` command with `{ id, voted }`; clicks HN's own `#up_<id>` or `#un_<id>`, or answers at once when HN already shows the wanted state | Shown voted while pending, the arrow pops; a toast on `failed` and on `unknown` (decision-0013) | implemented | device before the open SDK (vote and unvote, checked in HN's page); not repeated after it; toasts not checked on a device |
| More (feed) | Next page | `loadMore` command (click `a.morelink`), expecting a feed URL; falls back to `navigate({ url })` on failure; the next page is its own list (decision-0026) | Spinner and "Loading more" for at least 800 ms; disabled while pending | implemented | device (2026-11-12, page 2), adapter tests |
| Load more comments | The next part of the thread, appended below in the same screen | Opens the watch of the next `item.thread` key (`threadPartKey`); nothing navigates | Spinner and "Loading comments…" for at least 800 ms; "Couldn't load more comments" with Retry on a failed watch or after 10 s | implemented | adapter tests |
| Next page of comments | HN's next page of the thread, once every part shows | `navigate({ url })` | | implemented | static |
| Open the other N comments on the website | HN's page scrolled to the first comment past the last part | `showRest` command with the last comment read, scrolling to the one after it, then `viewWebsite()` | Spinner and "Opening…"; a toast on `failed` (the website is not shown then) | implemented | device before the open SDK |
| Comment `[–]` and `[+n]` toggle | Collapse a branch | Local state | | implemented | static |
| Same-page comment link | Reveal target and ancestors, then scroll | Local state | | implemented | static |
| Reply or add a comment | Draft against the selected account and parent, review on HN, submit there | `prepareReply` verifies the visible item, URL, editor and owner before filling. Signed out opens login | Errors preserve the draft. A reviewed copy requires an explicit choice before reuse | implemented | synthetic guards |
| Long press, swipe | Share, copy, view, save or vote. Hide and Flag require signed HN controls and confirmation | `setHidden`, `setFlagged`, vote and library actions | Uncertain results require checking HN | implemented | sheet on emulator, simulated guards |
| Profile Submissions, Comments, Favorites | Load Submissions with the profile, replace the list on tab changes | HN public lists | Retain the profile header | implemented | emulator for Submissions |
| Post | The draft (kept in local storage until sent or discarded) goes into HN's form, and HN's form posts it | `sendPost`: the `primary` context opens `/submit` unless it shows HN's form, waits for `ready.submit`, stops as signed out on HN's login form, runs `setField` per field, then `submit` (expects an item or feed URL, not the post URL), and finally returns the context to the page it showed (decision-0024) | Spinner and "Posting…" for at least 800 ms; HN's message from the `submit.form` feed on `REJECTED`; "Check Hacker News" with Try again, keeping the draft, on `unknown`; Post another only after HN accepted; Sign in when HN asks for the account, whatever the kept session says; a leave guard only while sending | implemented | device before the open SDK (one post, then the New list); applet draft not yet on a device; adapter tests |
| Me: Profile, lists, Guidelines, FAQ | The routed pages | `navigate({ url })` | | implemented | device (Upvoted, Guidelines) |
| Me: Settings (signed in or out) | The Settings screen: four theme cards, appearance modes for Solarized, and reading size; a tap applies the theme at once | `navigate({ screen: "settings", mode: "push" })`; the choice is written to `settings`/`app` (decision-0034) | No loading state; a failed write restores the previous theme with "Couldn't save the theme" | implemented | static; theme tests |
| Me: Sign in (signed out) | HN's login page in the `primary` context, returning to the front page | `navigate({ url: "/login?goto=news" })` | Me shows the standard error with Retry when HN's page fails before the account shows | implemented | static |
| Post: Sign in | HN's login page replacing the context's page, returning to it; the Post screen opens again once HN shows the account | `navigate({ url, mode: "replace" })`, then `navigate({ screen: "post", mode: "root" })` (decision-0024) | A failed or abandoned sign-in drops the return | implemented | static |
| Me: Sign out | Confirm, then follow HN's logout link | `signOut` action: the `signOut` command, expecting the `signedOut` reader, from the page `primary` shows, or from `/news` when that page has no logout link; signed out when observed, on `CONTEXT_REPLACED`, or on an unknown outcome once the page shows no account (up to 5 seconds) | Spinner and "Signing out…"; a "Signed out of Hacker News" toast; inline error otherwise | implemented | device before the open SDK (the Me tab returns to its login page); not repeated after it; adapter tests |
| Saved: folder chips with counts (All, Unfiled, each folder), search in the store, the filled bookmark (Edit) | Filter the library; open the Save editor | Local state; `navigate({ screen: "saved", mode: "replace" })` keeps the filter in the screen | Error notice with Try again when the service is unreachable; "Show all" when a filter matches nothing | implemented | device (running and unreachable service) |
| Saved: Manage folders (folder button in the header) | Open the Folders screen | `navigate({ screen: "categories" })` | Toasts for create, rename and delete; delete keeps its confirm step; inline error and reread after a failure | implemented | emulator 2026-12-03 (create, rename, delete with toasts) |
| Refresh button and pull to refresh (every routed screen; Saved and Categories reread the service) | Reload the page or the library | `reload()`; `library.retry()` | The icon turns and the progress bar shows after 250 ms, only while the page loads and for at most 10 s; content stays; "Couldn't refresh" inline with Retry on failure or past 10 s (`useRefresh`). No pull on Post, Categories and Save, which hold drafts | implemented | static |
| Save editor: Save, Save changes, Remove from Saved | Write the bookmark with its folders and note, then Back | `saveStory`, `updateStory` or `removeStory`, then `back()` | Spinner and "Saving…" or "Removing…"; toasts "Saved", "Changes saved", or "Removed from Saved" with Undo; conflict and uncertain outcomes reread and stay | implemented | emulator 2026-12-03 (save, edit, Remove with Undo) |

## Native feel

Checked against the factory's native-feel guidance on 2026-11-15 (revamp, decisions 0011 to 0014). On a phone: the Home feed with header chips, the discussion skeleton then comments, Back, Saved's error with Try again while the bookmarks service was off, and Me. The other items are checked statically only; dark theme, reduced motion and the Undo flows are not checked on a device.

| Item | Status | Evidence |
| --- | --- | --- |
| Theme tokens per theme (`solarized-light`, `solarized-dark`, `white`, `black`), applied before the first paint; HN's density and orange kept (decisions 0002, 0034) | implemented; not yet checked on a phone | [theme](../src/theme.css) `[data-theme]` blocks; [themes](../src/ui/themes.ts) `applyStoredTheme` |
| Screen motion through the SDK `ScreenStack` (decision-0033): screens under the front one stay mounted, so Back shows them at their scroll position; each screen reads its own route and status | implemented; not yet checked on a phone | [app](../src/app.tsx) `ScreenStack`; [screen helpers](../src/screen.ts) `usePageStatus` |
| Instant taps: rows and links open on the finger's lift; a discussion opened from a list draws the story at once, with the comment skeleton under it (decision-0033) | implemented; not yet checked on a phone | [press](../src/ui/press.ts) `tap`; [known stories](../src/data/known.ts); [item](../src/screens/item.tsx) |
| Tab bar on tab roots only; Back on details; reselect returns to start or scrolls to top | implemented | [app](../src/app.tsx) `isTabRoot`, `choose` |
| Menu corner clear on every screen | implemented | `.screen-head` right padding `--menu-corner` in [theme](../src/theme.css); [frame](../src/ui/frame.tsx) `ScreenHead` |
| One skeleton per destination, delayed fade, then one opacity breath | implemented; discussion seen on a phone | [skeletons](../src/ui/skeletons.tsx): story list, comment list, discussion, profile, info, results, post form, account, Saved, folders, choices |
| Content wins over loading; a failed refresh keeps content with "Couldn't refresh" | implemented | [screen helpers](../src/screen.ts) `viewOf` over each feed's data state (`dataOf`, from the feed store's status), `refreshing`; each routed screen |
| Stale first: kept data shows at once with the progress bar, never a skeleton; Home's feed and the account are kept on the phone for the next start (decision-0017) | implemented | `persist` on the `list.stories`, `list.comments` and `list.paging` feeds of Home's first pages and on the `session` feed in [the data layer](../src/data/index.ts); Hacklet bounds persisted data at 4 MiB per applet (least recently used first) and 7 days (decision-0028); an account change closes every store and forgets kept pages (decision-0024) |
| Empty and "not found" states only after the screen's feeds delivered on a settled page | implemented | `viewOf` with `delivered(...)` in feed, results, item, user |
| Errors with Try again and View website | implemented; Saved's error seen on a phone | [states](../src/ui/states.tsx) `LoadError`; Saved and Categories use `RetryButton` |
| Progress bar for work on shown content (after 250 ms) | implemented | [frame](../src/ui/frame.tsx) `PageScroller`; [feedback](../src/ui/feedback.tsx) `ProgressBar` |
| Pull to refresh and a labeled Refresh button | implemented | `PageScroller` with `usePullToRefresh`, which moves the indicator without renders and fades it out over 150 ms; `RefreshButton` in each header; no pull on Post, Categories and Save |
| Busy feedback of at least 800 ms and an outcome on every command | implemented | `useBusy` on More, Add a comment, Open the other N comments, Post, Sign out, Save, Remove, folder writes; toasts for votes, saves, removal, sign out and folder writes |
| Removals offer Undo | implemented | [save](../src/screens/save.tsx) `undoRemove`; folder delete keeps a confirm step (decision-0014) |
| Website cue on every control that shows the website | implemented | `WebsiteCue` in [story](../src/components/story.tsx) and [item](../src/screens/item.tsx) |
| Toast region raised above the tab bar | implemented | `.app.has-tabs .toast-region` in [theme](../src/theme.css) |
| Reduced motion covers `*`, `*::before` and `*::after` | implemented | the `prefers-reduced-motion` block in [theme](../src/theme.css) |
| Pressed states, compact metadata targets, no tap flash or text selection on controls | implemented | `.button`, `.icon-button`, `.vote`, `.chip`, `.list button`, `.tab` in [theme](../src/theme.css); the vote arrows keep their drawn size and reach 48×48 through a transparent `::after` |

## Data

| Collection or service path | Owner | Key | Shape version | Notes |
| --- | --- | --- | --- | --- |
| `library` service, `/v1/namespaces/hn/bookmarks/{itemId}` | Shared `bookmarks` servelet, local | HN item id as a decimal string | Snapshot `v: 1`, `kind: "hn.story"` | `url` (the discussion), snapshot, `searchText` (title, submitter, host), note (280 characters), folder ids, `savedAtMs`, revision |
| `library` service, `/v1/namespaces/hn/folders/{id}` | Shared `bookmarks` servelet, local | Random UUID | Store's | Name unique in the namespace, color, count; at most 200; deleting keeps the stories |
| Local storage `hn:saved-ids:v1` | Applet | Fixed key | 1 | Every saved item id, for Home's Save icons; rewritten on each change |
| Applet storage `settings`, key `app` | Applet | Fixed key | none | Theme, light/dark/auto preference and reading size. Older records keep their palette and use default size |
| Local storage `hn.reply.*` | Applet | Owner and parent | none | Draft text and handoff marker |
| Local storage `hn:saved-labels:v1` | Applet | Story id | 1 | Folder labels learned from the library |
| Local storage `hn.theme.1` | Applet | Fixed key | 1 | A copy of the theme choice for the first paint; the stored document wins |

The namespace is created with `PUT /v1/namespaces/hn` once per run. Saved, Folders and Save read the folders, counts and every saved id when they first open, again on resume, and after a write. Saved lists pages of 30 from the store; after a change or a return to the app it reads as many rows as it showed again, in pages of up to 100, and a reload that finds nothing changed leaves the list alone. A reload never undoes a save or removal made while it ran. A record whose snapshot the applet cannot read stays in the list as "Saved story in an unsupported format" with Remove, so the rows match the counts. Nothing from the earlier `bookmarks` service is imported (decision-0018). The store's routes and limits are in the servelet repository's `bookmarks/README.md`.

## Current work and verification

### Compact feed and four themes, 2026-12-16

An Android phone on Android 11 showed six complete stories at revision 29 and eight at revision 30 on the same Top feed. Verified all four palettes through Me → Settings, switched back to Light and opened a discussion from the comment rail. Reading size stays independent. The host owns the system bars and menu. Signed-in row controls and large system type were not tested on this phone.

### Hacker News redesign and Algolia search, 2026-12-15

Problem ID: hn-redesign-search · Spirit animal: 🦊 Fox

The [implementation plan at c58c8cc](https://github.com/nirvana-applets/hacker-news/blob/c58c8cc/.specs/current.md#current-work-and-verification) records the original steps. Decisions 0047 and 0048 supersede the proposed second context and manual first profile tab. The [review](review-hn-redesign-search.md) covers the first implementation. The branch is `feat/hn-redesign-search` from `ac1e024`. Version 0.6.0 is prepared for review only. No release or tag was created.

- Home uses ranked rows and a separate comments column. The + opens the existing Post form. The sliders menu offers refresh and settings. Hold a row to open actions. Swipe left to save or right to upvote an eligible unvoted story.
- The discussion provides collapse, author and OP labels, focused replies and a next-root control. Reader handles HN text posts and information pages. External articles open under the host website bar. Reply drafts go to HN for final review and submission. A handed-off draft can be cleared or edited after checking HN.
- Search starts with popular stories. It replaces the results URL after 320 ms of inactivity. Enter completes the query. Prior results stay inert during text changes. The URL carries the query, prefix, type, sorting, period and page. The website supplies counts, elapsed time and pagination. Back follows history. Home returns to the source feed where possible.
- The applet does not invent Ask excerpts, unread badges or profile counts absent from HN. The native host menu occupies the right corner. A saved label can read Saved until its folder name is known.

#### Verification

Android 17 emulator, developer build 0.6.0, SDK 0.0.3, real websites, signed out. Revision 3 covered Home, Ask, the action sheet, discussion, focused thread, Reader and Back, top search results, live SQLite queries, Comments and Last 24h. Revision 4 covered automatic profile submissions, a pause between words, updating results, numbered page 2, return to Home, custom dates, an empty search, Saved and signed-out Me. Typecheck, 27 existing tests, applet check, build and reproducible bundle verification passed. In-memory checks covered 192 search combinations, inverse controls and reply target guards. The final reply guard checks the visible row rather than a hidden field.

Signed-in votes, moderation, posting, reply submission, all palette and device combinations, and full navigation, scrolling, delivery and idle budgets remain unverified. Each settled search loads the website, which can take several seconds. A missing moderation row requires a manual check. Returning from a reply handoff can land on the parent comment.

### Earlier verification

Themes, 2026-12-10 (decision-0034): implemented, not yet checked on a phone. Solarized (Auto, Light, Dark), White and Black replace the warm-paper sets; Me › Settings chooses one with live swatch cards, the choice is kept in applet storage with a browser copy for the first paint, and the shell accent is `#cb4b16`. The pull indicator's disc has a hairline so it shows on Black. `typecheck`, `check` (no warnings), `build` and 27 tests pass. To check on a phone: a fresh start in Solarized Light and Dark with the phone's mode, live switching, each theme on Top, a discussion, Search, Me, Settings, a toast and a skeleton, cards distinguishable on White and Black, and the choice surviving a force-stop with no flash of Solarized.

Phone bug hunt fixes, 2026-12-10: implemented, not yet checked on a phone. Back from a screen with no history behind it that is not a tab root opens the context's start page: Hacklet restores the last screen on a fresh document at history index 0, so the router's own Back left the app from a restored discussion and reopening restored it again. The data layer keeps at most `limits.watchesMax` less five keyed stores open (the session and the router's watches take the rest); it kept 60, and Hacklet refuses a context's watches past 32 without an error the store sees, so every feed opened later stayed loading and showed "Couldn't refresh". A discussion renders its comments through `VirtualList` (`thread:<key>` keeps the heights), so opening or going Back to a thread of hundreds of comments draws only the rows near the view; a link to a comment further down scrolls towards it until it is drawn. A known story's discussion holds its actions row and Comments heading while the thread loads. The website cue keeps the title's last word with it (up to 24 characters), the Search tab does not focus its field on arrival, and Saved's comments chip is a bare icon. Flicker, reviewed from the code: the seeded discussion renders the same children in the same places as the real one, so nothing remounts when it lands; the thread keeps its skeleton and heading until its first comments arrive; loaders nobody tapped for (the Refresh icon, Saved's spinner) show after 250 ms and stay at least 500 ms (`useShownLoading`); folder rows are keyed by id. Still for the SDK: host Back on a restored entry, a visible error for a refused watch, and `useScrollMemory` setting the scroll again when a covered screen is revealed.

Version 0.4.0, 2026-12-10: the applet moves to 0.4.0 with the Hacklet SDK and tools 0.4.0, the release of the feed architecture it was rebuilt on; the kit copy in `let/` is exported from the 0.4.0 tools. `build`, `check` and `npm test` (23 tests) pass with the local 0.4.0 framework linked. Not published and not run on a device.

Phone pass fixes, 2026-12-10 (decisions 0031 and 0032): implemented, and checked on the phone at revision 35 in light and dark (signed out) except Refresh failing offline, an `http://` About link and a very long comment. The chip row's fade class is `has-more`, since `more` matched the list footer's rule, which centered the chips and pushed Top past the start. The Refresh icon and progress bar turn only while the page loads, at most 10 s, and "Couldn't refresh" carries Retry: a failed reload reports an error over a stale copy, and the old busy test counted stale as loading. The Home chip row starts at Top, scrolls a cut chosen chip fully into view with room beside it, and ends before the Refresh button (the general chips rule had bled it under the button). A discussion keeps how many thread parts it showed per page key in a bounded map in the data layer (`shownParts`, 50 discussions, cleared on an account change), so Back shows the same parts and the scroll position returns. Plain `http:` links open as `https:` (decision-0031). The tab bar follows the keyboard from the visual viewport alone, so it returns when Back closes the keyboard over a focused field. The selected Search tab draws a heavier lens instead of a filled one. A listed comment's "on:" story stays on the head line with an ellipsis. The meta line keeps HN's own site text, which for some sites includes a path segment (`twitter.com/i` is what HN writes for `twitter.com/i/...` links, as `github.com/user`); search and Saved, which have no HN text, show the bare host. A comment past the 48,000-byte record limit or 8,000 characters shows its start and "Comment too long to show here · Open on the website" (decision-0032). Not changed: the whole thread is still read and encoded again on each in-place change of HN's page (150 ms after it); reading only the changed rows needs a row cache keyed on HN's DOM, which is not simple to keep correct. Profile open has no synchronous work on mount beyond drawing a short profile, so the one slow frame was not traced to the applet. `build`, `check` (no warnings) and 23 tests pass.

UI review fixes, 2026-12-10 (decision-0030): implemented, not yet checked on a device. A long thread publishes its comments as up to 12 parts in one document, and the discussion loads the next part in place with Load more comments; past the last part, Next page of comments follows HN's own next page, and Open the other N comments on the website covers what no part holds. Story rows open the discussion from anywhere on the row and carry a comments chip; the meta line reads domain, score, age and submitter; the website cue follows the title. Comment rows put the collapse chevron and a small vote after the meta, and their actions are 48 dp buttons. Reply signed out opens HN's sign-in. Ages under a minute read "just now", karma has a thousands separator, links in a profile's About open, text areas grow with their text, the tab bar hides while the keyboard is open, Me lists Saved stories with a count, Post keeps its draft signed out with Sign in to post as its one button, and the Home chips fade only while more chips lie to the right. `build`, `check` (no warnings) and 17 tests pass. Not done: a splash in the theme's colours (needs the shell), a theme choice (the applet follows the system theme), score, age and comment count on Saved rows (not in the saved snapshot), and appending HN's next page of comments in place (needs a replace navigation that keeps the screen and its scroll, decision-0030).

Native-feel architecture (HN1 to HN3), 2026-12-10: implemented, not yet checked on a device. The page module publishes each page as feeds; the screens read them through the data layer, with no DOM reader, and the shipped module registers no `list()` or `one()` reader (decision-0027). The `post` and `me` contexts are gone: Post and Me are applet screens over the one `primary` context, the draft lives in the applet, and the account comes from the `session` feed (decision-0024). Review fixes: HN's sign-in form is found by its fields; a thread publishes only the comments that fit (decision-0029); Post returns the context to its page, stops at once on HN's login form, keeps the draft after an unknown outcome and reopens after sign-in; an account change resets the stores; Me shows an error with Retry; "No such item" shows; only Home's first pages persist (decision-0028); the search fallback observer stops after a response. `build`, `check` (no warnings), `typecheck` and 13 tests pass. To check on a device: Home, a thread of several hundred long comments (no trimmed thread; Read N more opens at the next comment), Search results from Algolia's JSON, a missing item (`/item?id=0`) and user, Me offline (error with Retry), and Home after leaving Post. Writes and sign-in or sign-out are checked only on a disposable account. A phone run saw HN's website stay in the accessibility tree after Back out of View website; the applet only decides the presentation, so this is reported to Hacklet (the cover path in its Android shell).

Shared bookmark store, 2026-12-03 (decisions 0018 to 0022): implemented and checked on the emulator Hacklet_Verify_API_37 (Android 17) with the Hacklet debug build. Journeys H1 to H8 of [the plan](plan-shared-bookmarks.md) pass; details in [verification-shared-bookmarks.md](verification-shared-bookmarks.md). Bench in the same session state as the old build: idle 2 ms/s and 136 MB PSS (old 1 ms/s, 138 MB), cold start 2.8 s (old 4.0 s). Not checked on a phone.

Runtime speed upgrade, 2026-11-18 (decision-0017): implemented, not yet checked on a device. Rebuilt for Hacklet's protocol 2, where Hacklet keeps each watch's last value and shows it at once as stale. Screens pick skeleton, content, empty or error from each watch's data state; stale data keeps the content with the progress bar. Home's feed watches (`stories`, `feed.comments`, `more`) are kept on the phone for the next start. When HN shows no account and the applet last saw one, the applet forgets the kept pages. Saved draws a library of more than 50 stories as a virtual list. `typecheck`, `check`, `build` and the servelet `check` pass with no warnings. To check on a device: a cold start shows the last feed before HN loads; Back to a feed or thread shows it at once; signing out, then a restart, shows no earlier feed with vote state; Saved with more than 50 stories scrolls smoothly and keeps its place after the Save editor and Back.

Local servelet, 2026-11-16 (decision-0015): implemented. The `bookmarks` service is the `hn-bookmarks` servelet; the Node backend moved to `legacy/`. Verified 2026-11-16 with the Hacklet debug build. On the emulator Hacklet_Verify_API_37 (Android 17): save a story, create a category, move the story into it with Edit, rename it, create and delete a second category; all of it survived a force stop and a reinstall, with no Service connections setup and nothing listening on port 8787. The database is `files/servelets/hn-bookmarks/bookmarks/data.sqlite3`. Requests took 240 ms after a cold start (203 ms opening the module) and 4 to 25 ms warm. Clear data empties Saved, and Remove deletes the servelet directory. On the developer's phone (Android phone, Android 11) the same journey up to the force stop passed: 533 to 583 ms cold, 11 to 19 ms warm. Clear data and Remove were not run on the phone, and the test bookmark and the category Books remain there. The applet has no category reordering, so that step does not apply.

Native-feel revamp, 2026-11-15 (decisions 0011 to 0014): the UI kit (Stage motion, toasts, progress bar, pull to refresh, busy feedback), a header row per screen, one skeleton per destination, the tab bar on tab roots only, vote and write outcomes as toasts, Remove with Undo and the website cue after article domains. Fallback fixes: "No results" and "No comments yet" wait for their readers. Routes, readers, commands, storage and the service are unchanged. `typecheck`, `check` and `build` pass. Checked on a phone as the Native feel section says (Home, discussion, Back, Saved's error, Me); the rest is checked statically only. Review fixes: Saved shows its error with Try again instead of "No saved stories" when the read failed with nothing saved; vote, Add a comment, Read N more and Sign out report a rejected command; the vote arrows' hit area is 48×48. Not checked on a device.

UX polish, 2026-11-15, on an Android phone with the Hacklet debug build of `fix/applet-ux-polish`: skeletons fade in and shimmer; Saved and Categories errors offer Try again; Search and Home after a search show their own screen at once (SDK router pending pushes). Verified on the device except a successful retry, because the bookmarks service was not running.

App icon and drawer entry (decision-0010), 2026-11-12, checked on 2026-11-13 on an Android phone (Android 11), signed in, with the Hacklet debug build of the same branch. The app drawer shows a Hacker News entry with the ribbon on orange; it opens the applet in its own window with the feed. Its Recents card shows the icon and accent. The pinned shortcut from Hacklet's "Add to home screen" opens the feed. The Hacklet applet grid, Applet info and the splash show the icon on its orange accent, after a Hacklet fix: the transparent icon had been drawn alone, white on white. Not checked: notifications, which this applet does not use. `check` passes with the icon.

Open SDK review fixes ([review](review-open-sdk-migration.md) findings 2 to 4), 2026-11-12. Implemented: "No such user", "didn't show its submit form" and a feed's "Nothing here yet" show only once the screen's own watch has read the current page, with the skeleton until then; Sign out counts `CONTEXT_REPLACED`, and an unknown outcome followed by a signed-out page, as done; the `account` reader answers signed out on HN's bare login page. `typecheck` for the applet, `check`, `build` and 13 tests pass. Not run on a device. Finding 1 (Back shows a skeleton) is being fixed in the SDK.

Open SDK migration (decision-0009), checked on 2026-11-12 on an Android phone (Android 11), signed in, with the Hacklet debug build of the same branch. `typecheck`, `check`, `build` and `npm test` (13 tests over the page module's readers and commands and the route table) pass. On the phone: the Top feed with vote arrows and Save buttons, a thread with nested comments and Add a comment, Back to the feed, the Me tab with the account card and its lists, Guidelines, Search with story results, the Post form with Post disabled while empty, and More loading page 2. Saved showed "Couldn't load saved stories" because the bookmarks service was not running. Not repeated, because they write to HN: vote, post and sign out. Choosing Home from the Saved overlay first closes the overlay and needs a second tap; the router keeps the earlier SDK's `select` rule, so this predates the migration.

Browser capabilities, checked on 2026-11-10 on an Android phone (Android 11) with revision 13, signed in to the disposable test account. Evidence kind: device with the real website; the window, location prompt and PDF on the outside page were started by a script run through WebView DevTools, with a user gesture. No code change was needed. `check`, `typecheck` and `build` pass. Results of the plan below:

1. Sign-in: verified. No new sign-in was needed after the update. The session lasted after Hacklet was force-stopped. Signing out from the Me tab showed HN's login page as the website; signing in returned to the Me tab. Not rechecked: Gmail Only's and X's sessions after that sign-out.
2. Links in: failed in Hacklet. An item link shared from Chrome while Hacklet is on Home, and the same link in Home's "Open a link", opens in Hacker News without a choice, but as HN's page under the website bar with the banner "Hacker News doesn't have a screen for this page"; Done then shows the item screen. An `hn.algolia.com/?query=rust` link behaves the same, and Done shows the results screen. A link shared while Hacker News is open loads in the context but the Me tab stays on screen. Back from a shared link goes to Hacklet Home, and a second Back to Chrome. See the platform issues below; the Hacklet update below resolves them.
3. Outside links: verified. A story link to another site opens in the same context under the website bar, and Done returns to the feed (or to Search results when opened from there). A window opened by that page shows under the website bar and Back closes it to the page. A location request shows Hacklet's "wants to use your location" prompt; Don't allow gives the page a denial. A PDF link downloads with Android's "Download complete" notification and the file in Downloads.
4. Links out: verified. HN serves no email link in comments or profiles; an about text with an address shows it as plain text. The footer's Contact link (`mailto:`) on HN's revealed feed opens Gmail's compose with the address filled in; the draft was discarded.
5. Dark mode and font size: verified. In system dark mode the applet and HN's revealed item page with its comment box are dark. Not shown: HN's login page, because HN sends a signed-in user from `/login` to the feed. At the largest text size (font scale 1.35) the feed, a 900-comment thread, the Post form and the Me tab stay readable and tappable, with no clipped text.
6. Regression: verified. Home's Past chip, a profile then Back keeping the thread's scroll position exactly, Search with the Comments filter, Saved's "Couldn't load saved stories" with the service stopped, and the Post leave guard (a typed title, then a tab: "Discard this post?"; discarded).

Platform issues, reported to Hacklet with these reproductions and not worked around:

- A shared or typed link shows the website even when the applet has a screen for it, and the banner says the applet has none. With Hacklet on Home, open `https://news.ycombinator.com/item?id=<id>` through "Open a link": HN's page shows with "Hacker News doesn't have a screen for this page, so here's the website."; Done shows the applet's item screen for the same page. The host pins the website (`user.viewWebsite`) for every link it opens, and the banner wording comes from whether the person chose View website.
- A link shared while the applet is open loads in its context but the screen does not change (also seen in Gmail Only): with the Me tab showing, share an item link to Hacklet; the context is at the item, the Me tab stays.
- Back from a shared link returns to Hacklet Home before the sharing app; the plan expects one Back to leave to the sharing app.
- A screen's leave guard uses the WebView's default `confirm()` dialog, titled "The page at "https://appassets.androidplatform.net…" says", which shows Hacklet's internal address. This predates the update.

Hacklet update, checked on 2026-11-10 on the same phone with revision 15, no applet code changed:

- Links in: verified. "Open a link" with `https://news.ycombinator.com/item?id=1` asks where it opens, titled with the site, with "Open in Hacker News", "Create a new applet" and Cancel. Open in Hacker News shows the applet's item screen, with no website pin and no banner; Back goes to Hacklet Home. With Hacker News already open, text shared from Chrome, "Look at this (https://news.ycombinator.com/item?id=1).", shows the same choice, the link loses its trailing punctuation, the item screen shows, and Back returns to Chrome. The first three platform issues above are resolved.
- Sign-in: applets share one website sign-in by default. The plan's wording, that each applet now has its own sign-in, was wrong. With the Applet info switch "Use a separate sign-in" on, Hacker News opened signed out, at HN's login page; turning it off asked "Sign Hacker News out of its separate sign-in?", and after Sign out the applet was signed in again with the shared session.
- Links that open a window on the revealed website, through test links added by WebView DevTools and tapped on the phone: a `target=_blank` link to HN loads in the same context; one to `x.com` opens X with its own screen; one to `example.com` opens as a sheet under the website bar, and Back closes it to HN's page.

2026-11-09, writes and Saved on a phone: `typecheck`, `check`, `build` and `npm test` passed (revision 9). On an Android phone, signed in: story and comment vote and unvote, checked in HN's own page; one post submitted, which opened the New list; sign-out, after which the Me tab shows its login page again (it showed a blank page before), and sign-in again. Add a comment opened a blank page because HN's `/reply` page does not answer stories; it now shows HN's item page at its comment box, and Done returns to the thread. No comment was submitted. With the service running: save with a new category, edit, rename and delete a category, and remove a story. Known limit: the applet has no edit or delete for the user's own posts, and HN refuses to delete a post that has replies.

2026-11-09, busy threads (decision-0008): `typecheck`, `check`, `build` and `npm test` passed. On an Android phone, signed in, a 1,105-comment thread showed as the item screen with 200 comments. "Read 912 more comments on Hacker News" opened HN's page at comment 201, and Done returned to the end of the thread. Hide and Show worked, and a profile then Back kept the scroll. Search now hides Next page when the results fit on one page. Remaining risk: 200 unusually long comments can still pass the page limit.

2026-11-09, search (decision-0007): `typecheck`, `check`, `build` and `npm test` passed. On an Android phone (Android 11), signed out: search from the tab, story and comment results with highlighting, both filters and sorts, Next page (page 2), opening a discussion and Back with the scroll kept, and the empty state. Not tested: a slow or offline search site.

2026-11-08, full migration (decision-0006):

- `check` (no warnings), `build`, `typecheck` and `npm test` (adapter read functions on hand-written HN-shaped pages, including the submit form, account and information pages) passed.
- Device (emulator, signed in to a test account): Home with chips, the Me tab, Upvoted, Guidelines, Search, the Post form and its leave guard, and Saved showing its error with the service stopped.
- Not exercised: posting (nothing may be posted), sign-out, Saved and the editors against a running service. Exercised on a phone on 2026-11-09, above.
- Known risk, superseded by decision-0008: a thread whose page exceeds the platform page limit showed a load error with the website button.

## Plan: browser capabilities update (2026-11-10)

Hacklet now gives website pages in an applet what a browser gives them: file downloads, popup windows, site permission prompts, links to other apps, dark mode and the system font size on website pages, links shared to Hacklet, and a separate website sign-in for an applet whose Applet info switch is on. The switch is off by default, so applets share one website sign-in. The SDK did not change. Hacker News needs no code change: it uses `signInUrl`, `account()` and `requiresAccount` as the platform expects, `safeUrl` already shows `mailto:` and other non-web links in HN text as plain text instead of a link that does nothing, and the theme follows `prefers-color-scheme`. This plan only verifies the applet under the new platform.

Verify on the phone with the current Hacklet debug build (`android/gradlew -p android :app:installDebug`) run from the Hacklet runtime checkout, and the applet (`npx hacklet applet dev install . --device <serial>`) from this repository. Do not vote, post, comment or change account settings, except on a disposable account the operator approves. Record the device, Android version, revision and results here, and keep account names and screenshots out.

1. Sign-in after the update. Applets keep sharing one website sign-in unless the separate sign-in switch in Applet info is on, so no new sign-in is expected. Record whether one was asked. Sign in through the Me tab; HN's login page shows as the website and returns to the Me tab. The session lasts after the app is closed and reopened, and signing in or out here does not change Gmail Only's or X's session.
2. Links in. Share a `https://news.ycombinator.com/item?id=<id>` link from another app to Hacklet, and paste one into Home's "Open a link". Hacklet asks where it opens, with "Open in Hacker News" and "Create a new applet"; Open in Hacker News shows the item screen. An `hn.algolia.com` search link opens on the results screen. Back from a shared link leaves to the app that shared it.
3. Outside links. A story whose link goes to another website opens that page in the same context under the website bar, and Done returns to the feed. If that page opens a window, the window appears as a sheet and closes back to the page. If it asks for the camera, microphone or location, Hacklet asks first; deny it. A file link on that page, such as a PDF, downloads with Hacklet's notification.
4. Links out. A comment or profile with an email address shows it as text. On a revealed HN page, such as a profile's about text shown as the website, a `mailto:` link opens Android's mail app.
5. Dark mode and font size. In system dark mode the applet is dark, and so are HN's pages shown as the website, such as login and the comment box. At the largest system font size, the feed, a busy thread, the Post form and the Me tab keep labels readable and controls tappable, with no clipped text.
6. Regression. Home chips, a thread with Back keeping the scroll, Search with a filter, Saved with the service stopped, and the Post form's leave guard.

Report each step as verified, failed or blocked. Fix a failure in the applet when the applet's code causes it; describe a platform failure with a sanitized reproduction instead of working around it in the applet.

## Interaction migration, 2026-12-14

The current development source uses the shared React tap and pull bindings. Existing routes and refresh callbacks remain screen-owned. Type checks, existing tests and local builds pass. The release build uses protocol 3 and SDK 0.0.4. See the changelog for phone verification limits.

## Bounded reads

2026-12-14. Use the shared mutation scheduler for HN and search. Reconnect when the layout table changes. Only a response matching the selected query, page, product and ranking can replace the DOM fallback.

## Action evidence

2026-12-14. Preserve the draft when a destination cannot prove authorship. Require a matching live account and exact item before a vote. A changed arrow alone does not confirm a server write.

If the submission form has no account name, retain the local draft without filling the form. Offer an explicit handoff to the website. An unconfirmed vote requires verification before another attempt. Reread vote-bearing stories and the account on cold start.

## Account changes during actions

2026-12-14. Keep a separate draft per account and for guests. Preserve unassigned legacy drafts without displaying them. Keep receipts when deletion fails and acknowledge only the displayed submission. All copies of an item share one pending vote.

## Submission evidence and sign-out

2026-12-14. Invalidate watches and old actions on account changes. Sign out only once from a verified account. Keep the draft after redirects that could indicate an existing story. Show recovered confirmations separately.

## Command admission and receipt lookup

2026-12-14. Check pending submission results before navigation. Require the active account at command entry and again before each effect.

## Ordered feeds and action recovery

Remount feedback on account changes. Bind votes, submissions and sign-out to their original receipt. An uncertain vote offers an explicit check before another attempt.

The Comments feed uses a measured window for rich-text rows. Resizing the header reveals its selected chip.

## Visible data and idle work

Comments reads use the measured list range. The full key order keeps the scrollbar and More in place. Covered pages may rest after the interaction tail.

## Native migration acceptance

Reference commit `589d188`, release 0.6.1, locked SDK and kit 0.0.5.
The observed 0.6.1 release bundle has SHA-256 `066e7cf8fa4e92a49e72e1f14bf341a2a790d28468a821330d5acfbec6a02625`.
The locked local build has SHA-256 `347ceb7a9a22ddb211b4f304a9c3561d2d87a86e2c2cdeb718eb43eb590583a2`.
Only `bundle.compat.builtAt` differed in the parsed JSON. Compare against the shipped bundle
in the frozen 0.7.2 Dev build at platform commit `75fe925`. Use a clean disposable emulator
install for each build. Repeat each pending case at parity time, with matching synthetic data
for private or changing content. The live observations below do not establish visual parity.
The route, interaction, native feel and data rows below use the preconditions, steps and
expected results in the corresponding tables at that commit, in their original order.
L rows exercise lifecycle and accessibility across screens. Capture the same synthetic
input, viewport, theme and font scale for both runs. Record evidence by ID, with
a separate result for each build. Prior device notes do not count as this baseline.
Keep account-changing actions on controlled pages. Preserve each ID when adding cases.

| ID | Case | Web reference | Kotlin embedded |
| --- | --- | --- | --- |
| R01 | search | Live Stories / Popularity / All time results | Live query, Stories and Comments populated |
| R02 | account | Pending | Pending |
| R03 | home, news | Top stories opened in Dev | Live Top rows in Compose. Emulator checked mapping /news to Home. Direct launch pending. |
| R04 | newest, front, newcomments, ask, show, shownew, asknew, jobs, best, active, from | Pending | Live New rows and refresh passed. Other paths pending |
| R05 | submitted, threads, favorites | Pending | Public profile Posts, Comments and Favorites loaded on emulator |
| R06 | hidden, upvoted | Pending | Both lists displayed for the matching fixture owner and refused the wrong owner |
| R07 | item | Comment rail opened discussion, Back restored Home | Live large thread scrolled. Back restored Top. Small branch folded and expanded Direct item launch passed on API 37. A second link reused the same Activity and left the open editor untouched. |
| R08 | user | Pending | Live author profile opened Posts. Back restored discussion Profile link validation and restored profile after an item launch passed. |
| R09 | formatdoc, faq, guidelines, lists, leaders | Pending | Live Guidelines and FAQ displayed. Other information routes pending |
| R10 | submit | Pending | Pending |
| R11 | submit-result | Pending | A controlled /r navigation showed rejection without disclosing the other author’s fields. No live POST |
| R12 | Other HN URLs | Pending | Pending |
| R13 | Other origins | Pending | Pending |
| I01 | Home tab | Pending | API 37 checked Back from Saved, Search and Me to the selected Ask feed, then normal exit. |
| I02 | Saved and Me tabs | Empty Saved and signed-out Me opened | Signed-out Me and populated Saved verified |
| I03 | Search field (Search tab or results) | Pending | Typed query settled and retained focus. Delayed prefix work now checks whether the IME already submitted the query. Previous results stay visible as bounded read-only snippets during a query change. Stories display excerpts and empty story searches offer comment search. Repeated literal highlighting passed on the emulator. Live visual parity pending. |
| I04 | Results: eight types, Popularity or Date and six periods including custom dates | Pending | Stories and Comments at Popularity and All time. Remaining filters pending |
| I05 | Results: numbered pages and arrows | Pending | Samsung custom range, Next, scroll to footer, Back restored page one footer, Next reopened page two at the top. Emulator also restored duplicate visits after recreation. |
| I06 | Results: story or comment links | Pending | Primary website target opened over Search and returned with renewed proof in the emulator fixture. Live comment links pending |
| I07 | Feed chips (Top, New, Best, Ask, Show, Jobs, Past, Comments) | Pending | Visited all eight chips. Verified public story lists and Comments navigation |
| I08 | Story title, comments, user | Pending | Emulator verified discussion, profile, Reader and next root. Samsung preserved the Reader position on resume, and Comments then Read returned to the top. API 37 checked comment jumps. |
| I09 | Save (swipe left, long press, or tap the saved label) | Pending | Left swipe opened Save. Cancel restored the feed. Story actions and saved marker verified |
| I10 | Upvote and unvote (stories and comments, signed in only) | Pending | Emulator fixture confirmed upvote and kept ineffective unvote uncertain |
| I11 | More (feed) | Pending | More loaded the next Posts page. Back restored the scrolled list at More |
| I12 | Load more comments | Pending | Pending |
| I13 | Next page of comments | Pending | The next link waits for all local parts. Multi-page live verification remains open. |
| I14 | Open the other N comments on the website | Pending | Website handoff implemented. Signed-out readers open the thread without an exact offset. Live check pending. |
| I15 | Comment `[–]` and `[+n]` toggle | Pending | Collapse hid nested comments. Reopening exposed the author link |
| I16 | Same-page comment link | Pending | Emulator test expanded linked ancestors while preserving an unrelated collapsed root |
| I17 | Reply or add a comment | Pending | Reply fields prepared in emulator fixture. Added parent context, formatting, form reveal and explicit clipboard fallback. Emulator checks cover selection boundaries and changed text after preparation. Manual handoff still needs visual verification. The fixture verified that a changed reply can be prepared after reloading the form, and the review warning survives storage until dismissed. Older website content requires explicit confirmation before replacement. Parent context is optional. The open reply uses the editor handoff instead of a second status shortcut. Keep editing prompts for a fresh form. Occupied-form and Unicode paste regressions passed. Offline access still requires live account proof. The Android control test pressed reload, discard, prepare, confirm, review, return and keep editing. Pending reply reviews no longer offer a shortcut bypass. Search matches individual quoted terms and limits excerpts to two lines. |
| I18 | Long press, swipe | Pending | Pending |
| I19 | Profile Submissions, Comments, Favorites | Pending | Posts populated. Other tabs pending |
| I20 | Post | Pending | Local preparation, unidentified form handoff, review return and changed fields covered on emulator. Submission outcome pending. Signed-out users can draft locally with a title count and guidelines. The account-switch fixture verified separate guest storage and no pending submission. |
| I21 | Me: Profile, lists, Guidelines, FAQ | Pending | Read live Guidelines and FAQ. Signed-in fixture restored Me after FAQ. |
| I22 | Me: Settings (signed in or out) | Four palettes and three sizes listed, Back restored Me | Settings, Solarized Dark and Large survived restart |
| I23 | Me: Sign in (signed out) | Pending | Website login and return verified without credentials |
| I24 | Post: Sign in | Pending | Login, return and Back to Home verified |
| I25 | Me: Sign out | Pending | The fixture followed logout to a signed-out page and cleared the account |
| I26 | Saved: folder chips with counts (All, Unfiled, each folder), search in the store, the filled bookmark (Edit) | Pending | Saved shows folder names or Unfiled. Counts, folder filter and edit verified. Search pending. |
| I27 | Saved: Manage folders (folder button in the header) | Pending | Pending |
| I28 | Refresh button and pull to refresh (every routed screen; Saved and Categories reread the service) | Pending | Pull gesture exercised. Samsung Feed options → Refresh returned live rows. Saved and folder refresh still pending. |
| I29 | Save editor: Save, Save changes, Remove from Saved | Pending | Save, remove and undo with note verified |
| U01 | Theme tokens per theme (`solarized-light`, `solarized-dark`, `white`, `black`), applied before the first paint; HN's density and orange kept (decisions 0002, 0034) | Pending | Pending |
| U02 | Screen motion through the SDK `ScreenStack` (decision-0033): screens under the front one stay mounted, so Back shows them at their scroll position; each screen reads its own route and status | Pending | Pending |
| U03 | Instant taps: rows and links open on the finger's lift; a discussion opened from a list draws the story at once, with the comment skeleton under it (decision-0033) | Pending | Observed title and domain with Loading before discussion delivery on emulator and phone |
| U04 | Tab bar on tab roots only; Back on details; reselect returns to start or scrolls to top | Pending | API 37 fixture checks tab root Back. Visual reselection and keyboard checks pending. |
| U05 | Menu corner clear on every screen | Pending | Pending |
| U06 | One skeleton per destination, delayed fade, then one opacity breath | Pending | Pending |
| U07 | Content wins over loading; a failed refresh keeps content with "Couldn't refresh" | Pending | API 37 checked consecutive refresh errors and a new ordinary read. Only errors from a refresh get the prefix. Browser notices dismiss independently. |
| U08 | Stale first: kept data shows at once with the progress bar, never a skeleton; Home's feed and the account are kept on the phone for the next start (decision-0017) | Pending | Emulator checks a public feed preview after leaving a discussion. No private list or action eligibility retained. |
| U09 | Empty and "not found" states only after the screen's feeds delivered on a settled page | Pending | Pending |
| U10 | Errors with Try again and View website | Pending | Startup retry recovered via the accessibility control. The controlled draft-return flow passed twice with the updated SDK. Terminal account subscription injection remains open. |
| U11 | Progress bar for work on shown content (after 250 ms) | Pending | Pending |
| U12 | Pull to refresh and a labeled Refresh button | Pending | Pending |
| U13 | Busy feedback of at least 800 ms and an outcome on every command | Pending | API 37 fixture checks the 800 ms minimum on Flag and Hide. Automatic receipt recovery skips the delay. Other command durations not individually measured. |
| U14 | Removals offer Undo | Pending | Pending |
| U15 | Website cue on every control that shows the website | Pending | Pending |
| U16 | Toast region raised above the tab bar | Pending | Pending |
| U17 | Reduced motion covers `*`, `*::before` and `*::after` | Pending | Pending |
| U18 | Pressed states, compact metadata targets, no tap flash or text selection on controls | Pending | Story actions now have a 48 dp wide target. Press and focus checks pending. |
| D01 | `library` service, `/v1/namespaces/hn/bookmarks/{itemId}` | Pending | Cold reopen and undo verified |
| D02 | `library` service, `/v1/namespaces/hn/folders/{id}` | Pending | Create and filter verified. Rename and delete pending |
| D03 | Local storage `hn:saved-ids:v1` | Pending | Restored from service on cold Home |
| D04 | Applet storage `settings`, key `app` | Pending | Pending |
| D05 | Local storage `hn.reply.*` | Pending | Draft writer coalescing and discard passed in post fixture. Reply uses the same writer with a parent-specific key. Reply recreation pending |
| D06 | Local storage `hn:saved-labels:v1` | Pending | Pending |
| D07 | Local storage `hn.theme.1` | Pending | Pending |
| L01 | Cold launch and warm restore with scroll anchor | Pending | Pending |
| L02 | First-frame palette and system appearance switch | Pending | Pending |
| L03 | Layout at narrow width and landscape | Pending | Pending |
| L04 | Large text, TalkBack order, motion disabled | Pending | Pending |
| L05 | Rotation during search and reply editing | Pending | Activity recreation restored search filters and the latest draft text. A forced revision conflict preserved local edits and saved after explicit resolution. |
| L06 | Offline open and refresh retry | Pending | Offline launch showed saved rows without action controls. Try Again restored live counts and actions |
| L07 | Account switch during a pending action | Pending | Owner change cleared review after uncertain vote. In-flight switch pending |
| L08 | Unknown outcome after process death | Pending | Pending |
| L09 | Private cache expiry without a live owner | Pending | Personal lists are memory-only. Runtime private expiry tested separately |
| L10 | Drawer, Recents, website return and shortcuts | Pending | Fixture covered the website while stopped and restored proof on resume. Launcher and shortcut checks pending |
| I30 | setHidden | Pending | A missing row stayed uncertain. Unhide required the exact story and signed inverse control. Undo is offered after live Hidden evidence for the exact owner and item. The emulator confirmed that a missing row alone cannot trigger Undo and the offered reversal still requires confirmation. |
| I31 | setFlagged | Pending | Fixture confirmed the inverse Flag control |

### Comparison sources and procedures

Use the frozen release live signed out for R01, R03, R04, R07 to R09, R12, R13,
I01 to I08, I11 to I16, I19, I21 to I24, I28, U01 to U05, U12, U15 to U18,
D04, D07, L01 to L04 and L10. Stop at the sign-in page. Use local disposable
library data for I09, I26, I27, I29, U14, D01 to D03 and D06.

Use controlled DOM fixtures on Android for R02, R05, R06, R10, R11, I10, I17,
I18, I20, I25, I30, I31, U06 to U11, U13, D05 and L05 to L09. Run the frozen
web UI and adapter against synthetic pages in a test-only Dev build with exact
HTTPS request interception, external traffic denied and fake accounts A and B.
Keep this build separate from the unmodified timing reference. Compare equivalent
Kotlin runs against the same inputs. Record adapter-only results separately.
A missing fixture or unreachable path remains a gap. Never infer a live pass.

- I30 and I31. Start with a fresh signed-in synthetic story. Long press, choose
  Hide or Flag, confirm once and verify the inverse control on a new document.
  Undo and verify the original control. Repeat with missing evidence and require
  an uncertain result without replay.
- L01. Scroll Home to a known row, background and resume. Check the same anchor.
  Stop the process and reopen, recording the cold start separately.
- L02. Save each palette, relaunch and toggle system appearance. Check the first
  frame and that only automatic settings follow the system.
- L03. Rotate a long discussion at narrow width. Verify readable text and no
  clipped or overlapping controls.
- L04. Enlarge text, disable animations and traverse the tabs and first story
  with TalkBack. Require labels, ordered focus and no motion dependency.
- L05. Rotate mid-query and mid-draft. Verify retained text and no submission.
- L06. Disconnect after loading Home. Refresh, reconnect and retry. Check retained
  content, error feedback and one successful refresh.
- L07. Delay A's vote, switch to B and release A's response. No A data or success
  message may reach B.
- L08. Kill after dispatch but before confirmation. Reopen, inspect the receipt
  and verify that no second effect occurs.
- L09. Advance the test clock past 72 hours and withhold live proof. Verify the
  native cache is empty. Record legacy behavior independently of the new rule.
- L10. Open through the launcher and shortcut, switch through Recents, reveal
  the site and return. Check the correct applet, session and Back destination.

## Kotlin migration in progress

The tables above describe the 0.6.1 behavior to preserve. Build 0.7.0 under android. Start with a bounded list from the primary context and select the feed by path and query. Bind discussions to the item and part key. The search origin needs a separate mounted context. Confirm account proof for private views and invalidate both pending and accepted proof on document replacement. The comparison ledger remains pending until each Android journey is observed.

### Factory feedback

- GO-05 now explains how to package the service digest and check the final APK. Verified the build with kit index SHA-256 3fde4d53a431ffd9e5f2f5f1c63b4264f61e4c0a41f8f476ed70e4ef3cd493ff.

- Unchanged data after website review left actions locked. The Kotlin stack now documents the Website signal and rechecking proof. Verified with the unchanged fixture and refreshed kit index SHA-256 4e9ce85b0c9652467a6912656f6b4b3bbdabf17bd3f614c7fe87868123fe53ae.

- Native service binding was missing from the starter workflow. After GO-05, the Kotlin app packages the checked module in moksha-services and uses the public session call. Consulted build-servelet, service and distribution. Kit index SHA-256 90a50bbcb2e564601e786d2b2d1ef48bf9f28cc02c70b1416c996dbc0bcca1a1. The embedded module digest matched the local build and records survived a cold launch.

- The clean Kotlin starter built, but screen navigation alone could not open another website path. The native SDK now exposes loadPath for validated same-origin reads. Keep approved routes in this project.
- The embedded bridge lost keyed feeds and assumed every snapshot contained a list. DATA-04 describes feedKey and single-value rows after the bridge change.
- Consulted the kit entry, safety, applet entry, Kotlin, create-applet, adapt-website, discovery, adapter, navigation and data. Keep the page module as the sole source for extraction and command guards.
