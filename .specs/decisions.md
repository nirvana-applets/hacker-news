# Hacker News decisions

Use [the current specification](current.md) for the active implementation. Historical decisions can refer to paths or behavior that existed only at their original revision.

## decision-0001: Adopt current applet baseline

- Date and origin: 2026-11-01T19:25:00+05:30, agent adoption of existing code, README and recorded user choices. This is the record creation date, not a claimed date for every inherited decision.
- Choice and rationale: Preserve one stable `hn-bookmarks` app, Home, Search, Post, Saved, Me, top-right native options, hidden sources and owned UI. The user requested durable local records and a shared menu default; existing UI/data decisions are preserved, not newly inferred approval.
- Evidence and supersession: [manifest](../applet.json), [current spec](current.md) and its historical evidence. Supersedes stale README version and blanket provider-action assertions, not historical records.

## decision-0002: Preserve product-specific choices

- Date and origin: 2026-11-01T19:25:00+05:30, inherited user design direction and agent implementation as described in previous README/code.
- Choice and rationale: Preserve compact story headings shared across feeds/discussion/Saved, current 15px/21px story title treatment, compact domain/metadata rows, orange identity and 48px standalone Save controls. Category normalization uses NFKC/whitespace/case rules, uniqueness and revision checks. Category deletion preserves stories; no active membership means Uncategorized. Comment disclosure collapses branches and same-page links open target/ancestors before scrolling. Account/private list data is not eligible for public failed-refresh caching. The user requested denser HN presentation; shared story components, normalization and disclosure mechanics are inherited engineering choices. Search placeholder is an implementation gap, not approved deferral.
- Evidence and supersession: [current spec](current.md), applet source and historical records linked there. Supersedes none. Future changed decisions append here and update current.md.

## decision-0003: Rebuild on SDK 0.0 with typed sources and screens

- Date and origin: 2026-11-06, the Genesis repository revamp requested by the user; implementation choices by the agent.
- Choice and rationale: The applet moves to manifest schema 5. Three sources (`primary`, `post`, `me`) publish typed data, and one React foreground renders ten screens. Votes, posting and sign-out run as declared intents instead of page scripts. The signed-in account reads from its own `me` source at `/news?account=1`; a timestamped `account` value forces a fresh read after sign-out. Every screen leaves the shell menu button's top-right corner clear with a floated spacer. Product choices from decision-0002 stay in force.
- Evidence and supersession: [manifest](../applet.json), [sources](../src/sources) and the 2026-11-06 device check in [current](current.md). Supersedes the schema 3 page and source structure described in decision-0001; the five tabs and data stay.

## decision-0004: Edit saved stories on a screen

- Date and origin: 2026-11-06, agent choice during the SDK 0.0 rewrite.
- Choice and rationale: Save and Edit push a `save` screen carrying a story snapshot, replacing the old dialog. Android Back closes it through the stack and no leave guard is needed. Conflict and uncertain-write rereads, category creation and confirmed removal are unchanged.
- Evidence and supersession: [save screen](../src/screens/save.tsx). Supersedes the story dialog from the previous release.

## decision-0005: Move to the adapter runtime as a vertical slice

- Date and origin: 2026-11-08, step 7 of the session projection migration requested by the user; implementation choices by the agent.
- Choice and rationale: The applet moves to manifest schema 6 with one `primary` context and an adapter (`feed`, `item`, `user` pages) that publishes regions and actions instead of typed sources and intents. Votes are a desired-state `setVoted` action that clicks HN's own vote link, so the account's vote token stays in the page. Reply, comment and sign-in open HN's pages in the same context; unrouted HN pages show as the website, replacing the `website-*` routes and the `unsupported` screen. Only Home, discussions and profiles are ported; the other screens wait for step 8 and are listed as pending in [current](current.md). A `news` route is kept beside `home` so the front page's own links and its More pages stay on the feed screen.
- Evidence and supersession: [manifest](../applet.json), [adapter](../src/adapter.ts), [adapter tests](../test/adapter.test.mjs). Supersedes the sources and intents of decision-0003; the product choices of decision-0002 stay in force.

## decision-0006: Complete the adapter runtime migration

- Date and origin: 2026-11-08, step 8 of the session projection migration requested by the user; implementation choices by the agent.
- Choice and rationale: Home, Post and Me are website contexts (`primary`, `post` at `/submit`, `me` at `/news?account=1`), so each tab keeps its own HN history and the sign-in page appears in the tab that needs it. Search, Saved, Categories and Save are applet screens opened above the active context; Saved's category manager becomes its own `categories` screen. Every HN list and information page is routed, so links from profiles and Me stay in the app. Posting fills HN's own form field by field and submits it, and HN judges the post: a story or list page counts as accepted and the form again as rejected, with HN's message shown. The submit form and HN's guideline pages show no account, so they report none instead of a signed-out state. Search stays a placeholder.
- Evidence and supersession: [manifest](../applet.json), [adapter](../src/adapter.ts), [app](../src/app.tsx). Completes decision-0005 and removes its pending list.

## decision-0007: Search through HN's search site

- Date and origin: 2026-11-09, the developer's everyday-features plan asked for a working Search tab instead of the placeholder; design choices by the agent.
- Choice and rationale: Search reads HN's own search site, `https://hn.algolia.com`, which the manifest adds as an origin. The plan suggested a separate `search` context, but an applet may have only three contexts and Home, Post and Me use them, so results open in the `primary` (Home) context through a `search` route (pattern `/` with the `query` key, placed before `home`) and a `results` screen. The Search tab stays highlighted while Home shows results. The Search tab fills its field with the last search. Story and Comments filters and the Popular and Newest sorts replace the page; Next page pushes the next page's URL instead of a page action, so Back walks pages and searches. Results are read only: vote and reply stay on HN's own pages, which open from a result. The search site writes "1 points" and "1 comments"; the adapter writes them as HN does.
- Evidence and supersession: [manifest](../applet.json), [search page](../src/adapter/search.ts), [search screens](../src/screens/search.tsx). Supersedes decision-0006's "Search stays a placeholder".

## decision-0008: Show the first 200 comments of a busy thread

- Date and origin: 2026-11-09. The developer's everyday-features plan (F9) asked that busy threads show in the applet; the agent chose the bound.
- Choice and rationale: HN puts a whole thread on one page. A thread of about 1,100 comments carries some 270k characters of text, which is past the platform's 192 KiB page limit, so the thread showed a load error and then the website. Marking the region `virtualized` does not help: the runtime keeps every record whose element is in the DOM, and HN renders every comment. The `comments` region therefore reads the first 200 rows (`SHOWN_COMMENTS`), about 600 bytes each on a measured thread. A `rest` region counts the remaining rows. The item screen ends with "Read N more comments on Hacker News": its `showRest` page action scrolls HN's page to the first comment left out, and the website then shows from there, in the same session, with Done to return. A thread whose first 200 comments are unusually long can still pass the limit and show the load error with the website button.
- Evidence and supersession: [item page](../src/adapter/item.ts), [item screen](../src/screens/item.tsx). Replaces the known risk recorded under decision-0006.

## decision-0009: Move to the open SDK

- Date and origin: 2026-11-12, the developer's open SDK plan moved this applet first, as the pilot; the reader and command shapes below are the agent's choices.
- Choice and rationale: [src/page.ts](../src/page.ts) replaces the adapter with named readers and commands; the read functions in `src/adapter/` stay. Readers are named by what they read, prefixed where two pages read different things under one name (`feed.comments` and `item.comments`, `ready.info` and `ready.submit`). Commands take plain arguments such as `{ id, voted }` instead of a record target, because the page shows the id and a command needs no watch to act. Each screen opens its watches under its own id with `when` guards built from the routes that show it, so a watch stops reading when its context leaves the screen's pages. The router's route table in [src/routes.ts](../src/routes.ts) keeps the 29 routes in order and marks the account, submit and `/r` routes `requiresAccount`, as the old manifest did through its pages. The `account` reader answers `null` on a page that shows no sign-in evidence (the submit form, the search site, a loading page), so those pages no longer read as signed out; Genesis's router was changed to accept that. Sign out now waits for the `signedOut` reader instead of a page identity.
- Evidence and supersession: [page module](../src/page.ts), [routes](../src/routes.ts), [screen helpers](../src/screen.ts), [adapter tests](../test/adapter.test.mjs). Replaces the adapter runtime described by decision-0006; screens, data and behavior are unchanged.

## decision-0010: An app icon and an app drawer entry

- Date and origin: 2026-11-12. The developer asked to build on Genesis's applets-as-apps features and update the applets as needed; the artwork and the drawer choice are the agent's.
- Choice and rationale: `shell.icon` is [assets/icon.png](../assets/icon.png), original artwork: a white bookmark ribbon with an up arrow cut out of it, on a transparent background that the shell fills with the `#ff6600` accent. It shows the app's two jobs, reading HN and saving stories, without copying HN's or Y Combinator's logo. With the icon, the Recents card, the launch splash and pinned shortcuts show the ribbon instead of the letter H. The Genesis repository's bundle selection marks this applet `drawer: true`, so the APK gives it its own app drawer entry, labeled "Hacker News", which opens the applet in its own window.
- Evidence and supersession: [manifest](../applet.json), [icon](../assets/icon.png). Adds to decision-0003's accent; nothing is superseded.

## decision-0011: Adopt the native-feel UI kit

- Date and origin: 2026-11-15. The developer asked to revamp every applet with the factory's native-feel guidance, at the quality of the X applet; the choices below are the agent's.
- Choice and rationale: the applet takes the kit pieces in `src/ui/` (Stage and ghost motion, toasts, the delayed progress bar, `useBusy`, pull to refresh, `LoadError`, `WebsiteCue`) and theme tokens for light, dark and `data-theme`, mapped to the warm paper and HN orange of decision-0002. Each destination has its own skeleton shaped like its content, fading in after 120 ms and shimmering, which replaces the neutral static skeleton default. Content wins over loading, and a failed refresh keeps the content with an inline "Couldn't refresh". The compact titles, Verdana, paper colors and 48px Save and vote targets stay.
- Evidence and supersession: [theme](../src/theme.css), [skeletons](../src/ui/skeletons.tsx), [frame](../src/ui/frame.tsx), [screen helpers](../src/screen.ts). Supersedes the static skeleton default; decision-0002 stays.

## decision-0012: A header row per screen and the tab bar on tab roots only

- Date and origin: 2026-11-15, agent choice following the factory design guide.
- Choice and rationale: every screen draws a fixed header above its scroller, with the title (or Home's feed chips) and a Refresh button, and pads its right side by `--menu-corner` for the shell's menu button. This replaces decision-0003's float spacer in the first row. There is no Back arrow and no app name. The tab bar shows on tab roots only (Home's seven feeds, Search and its results, Post, Saved, Me); pushed screens such as a discussion, a profile, a profile's lists, Categories and Save have none, and Android Back returns. Manage categories moves from a button under the Saved list to a folder button in Saved's header.
- Evidence and supersession: [app](../src/app.tsx) `isTabRoot`, [frame](../src/ui/frame.tsx) `ScreenHead`. Supersedes decision-0003's corner spacer; decision-0001's single tab bar stays.

## decision-0013: Outcomes as toasts and the website cue after article domains

- Date and origin: 2026-11-15, agent choice.
- Choice and rationale: a vote that fails or that HN does not confirm says so in a toast instead of an inline line under the row, so the list does not shift. Saves, removal, sign out and category writes end in a toast too. Article titles carry the website cue after the domain, because an article is another website; reply, Add a comment, Read N more comments and Sign in to comment carry it as well. The comment toggle uses HN's `[–]` and `[+n]` look.
- Evidence and supersession: [story components](../src/components/story.tsx), [item](../src/screens/item.tsx). Supersedes the inline vote error.

## decision-0014: Remove a saved story with Undo

- Date and origin: 2026-11-15, agent choice following the native-feel rule that removals offer Undo.
- Choice and rationale: Remove from Saved acts at once, closes the editor and shows "Removed from Saved" with Undo, instead of a confirm step. Undo saves the story again with its categories that still exist; it counts as newly saved, so it moves to the top of Saved. Deleting a category keeps its confirm step, because a recreated category would get a new id and its stories would not return to it.
- Evidence and supersession: [save](../src/screens/save.tsx) `undoRemove`, [categories](../src/screens/categories.tsx). Supersedes decision-0004's confirmed removal; the Save editor stays a screen.

## decision-0015: Keep bookmarks in a local servelet

- Date and origin: 2026-11-16, user request to move the Hacker News backend to a servelet that runs on the phone.
- Choice and rationale: the `bookmarks` service runs as the `hn-bookmarks` servelet, a Go port of the Node store compiled to wasm, with the same `GET /health` and `POST /v1/documents`, the same collections, limits, revision checks and error messages. Saved no longer needs a computer, port 8787, a tunnel or a token. Data lives in Genesis's private storage on the phone and is deleted when the applet is removed or its data cleared. Records in the old Node backend's database are not copied to the phone; nothing imports them. The Node backend is kept under `legacy/` for history. `start.sh` stays because the collection launcher expects one in every applet. A request with a JSON `null` body answers "Invalid JSON" instead of the Node store's "Expected an object"; the applet never sends one.
- Evidence and supersession: [service.json](../service.json), the servelet in the servelets collection (`hn-bookmarks/`), [legacy](../legacy/README.md). Supersedes the personal single-token backend of decision-0001's baseline; the service id and record shapes are unchanged.

## decision-0016: Keep the Post context

- Date and origin: 2026-11-17; agent choice after a phone measurement. Problem ID: `applet-performance` · Problem: Find what makes page switches, loads and like/save actions lag in the built applets · Spirit animal: 🐆 Leopard
- Finding: Genesis now starts an applet's pages one after another and rests each page the applet is not using. On a phone the feed idles at 4 to 9 ms of processor time per second with all three pages open (about 280 before).
- Choice and rationale: the `post` context stays. The Post tab keeps its own history and its draft's form while the user reads Home, and the leave guard depends on that. Loading `/submit` in `primary` would replace the feed's page and lose its scroll position on return. The page now starts after Home and rests, so it costs memory for one small page and nothing else.
- Rules and journeys: Post tab, submit, leave guard.
- Evidence and supersession: phone measurements, 2026-11-17. None superseded.

## decision-0017: Render from kept data, keep Home on the phone, virtualize long Saved lists

- Date and origin: 2026-11-18; agent choice while upgrading the applet to Genesis's runtime speed work. Problem ID: `applet-performance` · Problem: Find what makes page switches, loads and like/save actions lag in the built applets · Spirit animal: 🐆 Leopard
- Choice and rationale: Genesis now keeps each watch's last value and shows it at once, as stale, while the page reads again. Screens decide what to draw from each watch's data state (`watchStatus`): content whenever there is data, fresh or stale, so no screen shows a skeleton over data Genesis kept. Home's feed watches use `persist`, because Home is the first screen and HN's lists are public. When HN shows no account and the applet last saw one, the applet calls `forgetCached`, so a signed-out start never shows the last account's feed with its votes; the applet remembers only "signed in" or "signed out" in its own storage to avoid forgetting on every signed-out start. Saved draws more than 50 stories with `VirtualList`. Feeds stay plain lists: HN pages hold 30 rows. The discussion stays a plain list: its rows vary from one line to many paragraphs, Back must return to the exact comment (checked on a phone before), and a link to a comment on the same page scrolls to a row a virtual list might not have drawn. The thread already stops at 200 comments.
- Rules and journeys: every routed screen's loading and empty states, cold start, Back, sign out, Saved.
- Evidence and supersession: [screen helpers](../src/screen.ts), [feed](../src/screens/feed.tsx), [saved](../src/screens/saved.tsx), [app](../src/app.tsx). None superseded.

## decision-0018: Keep saved stories in the shared bookmark store

- Date and origin: 2026-12-03, user request to move Saved to the folder-based bookmark servelet shared by applets (`nirvana-applets/bookmark-servelet`), starting fresh.
- Choice and rationale: `service.json` is `{ "serviceId": "library", "runtime": "local", "servelet": "bookmarks" }` and `applet.json` declares the service `library`. The new service id gives the store an empty database: nothing is imported, by the user's choice, and the old `bookmarks` database stays on a device that had the old version until the applet's data is cleared. The applet has no servelet code of its own; `servelets/hn-bookmarks` is deleted. The servelet still runs on the phone, so decision-0015's privacy and offline properties hold.
- Evidence and supersession: [service.json](../service.json), [library](../src/library.ts). Supersedes decision-0015 in part (the servelet, its collections and record shapes); the servelet stays local.

## decision-0019: Find the servelet in the shared servelets directory

- Date and origin: 2026-12-03, agent choice from Let's lookup rule.
- Choice and rationale: the Let tools look in one servelets directory: `--servelets`, then `LET_SERVELETS_DIR`, then the nearest ancestor directory named `servelets/`. The shared repository is cloned at `applets/servelets` in the workspace, so the applet must not have a `servelets/` directory of its own, not even leftover build output. CI checks out `nirvana-applets/bookmark-servelet` at a pinned commit with a pinned Go version.
- Evidence and supersession: [genesis-check](../.github/workflows/genesis-check.yml), [genesis-release](../.github/workflows/genesis-release.yml). None superseded.

## decision-0020: One library under the namespace `hn`

- Date and origin: 2026-12-03, plan choice.
- Choice and rationale: every request goes under `/v1/namespaces/hn/`, labeled `Hacker News`; the applet sends `PUT /v1/namespaces/hn` once per run before its first read. Hacker News keeps one library on the phone whatever HN account is signed in, as before. The item id is the bare HN item id as a decimal string (the old `hn:item:` key prefix is dropped). The snapshot is `{ v: 1, kind: "hn.story", … }`; it keeps the applet's existing field types (`itemId` a string, `articleUrl` and `submitter` null when absent) rather than the plan's number and empty strings, because the screens already handle those and the servelet never reads a snapshot. `searchText` is the title, the submitter and the article's host.
- Evidence and supersession: [library](../src/library.ts) `snapshotOf`, `readSnapshot`. None superseded.

## decision-0021: Folders and notes instead of categories

- Date and origin: 2026-12-03, plan choice following the store's model.
- Choice and rationale: categories become folders, as the store calls them, with its limit of 200 instead of 50; the screen is titled Folders and shows a count per folder. A story with no folder is Unfiled. Deleting a folder keeps its stories and keeps its confirm step. The Save screen gains one Note field of up to 280 characters, shown on the story's row in Saved; Saved's search runs in the store and matches titles, submitters, sites and notes. The Save icon on a story row is filled when the story is saved, and a tap on a filled icon opens the editor with Remove. Undo after Remove saves the story again with its old `savedAtMs`, folders that still exist and note, so it returns to its place.
- Evidence and supersession: [save](../src/screens/save.tsx), [saved](../src/screens/saved.tsx), [categories](../src/screens/categories.tsx), [story components](../src/components/story.tsx). Supersedes decision-0014's "counts as newly saved"; its Undo otherwise stays.

## decision-0022: Home reads saved ids from a local copy

- Date and origin: 2026-12-03, agent choice after an emulator measurement.
- Finding: filling Home's Save icons from the store started the servelet's WebAssembly runtime at every launch: native heap rose from 24 MB to 78 MB and idle PSS from 138 MB to 195 MB, far past the plan's 10 % budget.
- Choice and rationale: the applet keeps the saved item ids in its own local storage (`hn:saved-ids:v1`), written whenever the set changes, and Home reads that copy. The servelet starts only when Saved, Folders or the Save screen opens, or on a write. Only this applet writes its store, so the copy stays current; with no copy (first run, cleared storage) Home reads the store as before. Saved, Folders and Save still read the store, and reread it on resume.
- Evidence and supersession: [library](../src/library.ts) `SAVED_IDS_KEY`, `useIsSaved`; emulator bench, 2026-12-03. None superseded.

## decision-0023: The launcher icon shows the site's favicon on the Nirvana gradient

- Date and origin: 2026-12-04. The developer asked for every applet's icon to carry the site's own favicon (not the Nirvana mark) on a gradient like the Nirvana website's, or on white.
- Choice and rationale: `shell.icon` is [assets/icon.png](../assets/icon.png), 512 × 512: Y Combinator's favicon (the white Y on an orange `#ff6600` tile, from news.ycombinator.com's `y18.svg`), as a rounded tile with a soft shadow, centered on the website's ember gradient (`#e8ba5c`, `#d8673f` 45 %, `#a0322f` 75 %, `#4e1430`) running from the top left to the bottom right. The icon is opaque, so the accent no longer shows behind it. The gradient keeps the applets recognizable as one family; the favicon makes each one recognizable as its site. The mark is the site owner's trademark: before a public release, check that the store's and the owner's brand rules allow it.
- Evidence and supersession: [icon](../assets/icon.png), [manifest](../applet.json). Supersedes earlier icon choices where they differ.


## decision-0024: One website context; Post and Me are applet screens

- Date and origin: 2026-12-10; the native-feel architecture plan (work packages HN1 and HN2), with details chosen by the agent.
- Choice and rationale: the manifest keeps only the `primary` context. Search, Post, Saved and Me open as overlay roots from the tab bar; Post keeps its draft in the applet (local storage until sent or discarded) and Me shows the `session` feed, so neither needs a website context of its own. The `account`, `submit` and `submit-result` routes stay as fallbacks, so HN's `/news?account=1`, `/submit` and `/r` URLs still draw the Me and Post screens when the context reaches them. Sending a post borrows `primary`: it opens HN's form there, posts it, and then returns the context to the page it showed before (Back over the steps it added, or a replace), so Home never lands on `/submit`. HN's bare login page counts as ready and as signed out, so Post stops at once and offers Sign in. Sign in from Post replaces the context's page with HN's login page, which returns to that page; once HN shows the account, the shell opens the Post tab again with the draft. When HN shows another account, or none, the data layer closes every keyed store, forgets the context's kept pages and bumps an epoch the screens read, so no screen shows the last account's votes or lists. Journeys: Post, sign-in from Post, Me, sign out, Home after a post.
- Evidence and supersession: [manifest](../applet.json), [routes](../src/routes.ts), [actions](../src/data/actions.ts) `sendPost`, [data layer](../src/data/index.ts) `epoch`, `afterSignIn`, [app](../src/app.tsx) `useResumeAfterSignIn`, [Post](../src/screens/post.tsx). Supersedes the `post` and `me` contexts of earlier versions.

## decision-0025: The page publishes feeds and keeps one observer on HN's layout

- Date and origin: 2026-12-10; the native-feel architecture plan (HN1), with the observer kept by agent choice.
- Choice and rationale: the page module's `start` parses each HN page once its document is ready and publishes it as keyed feeds (names in [src/shared/feeds.ts](../src/shared/feeds.ts)); the screens read only these feeds through the data layer. A debounced (150 ms) observer of HN's `#hnmain` stays attached for the page's life, because HN changes a page in place for votes, collapsed comments and similar class changes, and the feeds must follow; publishing never changes the DOM, so it cannot loop. On HN's search site the results come from Algolia's JSON (`net.tap`); the drawn results are read only when no response filled the search within 3 seconds or the engine cannot tap, and that observer disconnects once a response fills a search. The search site shows no top bar, so it publishes no session and the session keeps the account the last HN page showed.
- Evidence and supersession: [start](../src/page/start.ts), [HN pages](../src/page/hn.ts), [search](../src/page/search.ts). None superseded.

## decision-0026: More opens the next page as its own page

- Date and origin: 2026-12-10; agent choice.
- Choice and rationale: each HN list page is its own URL and its own page key, so More shows page 2 as a new list in the same context, with Back returning to page 1 at its scroll position. Rows are not appended across pages, so a story that moved from page 1 to page 2 between loads can show on both, as on HN. Journeys: Home's feeds, profile lists.
- Evidence and supersession: [feed](../src/screens/feed.tsx), [page keys](../src/shared/feeds.ts) `pageKey`. None superseded.

## decision-0027: The shipped page module holds only feeds, readiness, account and commands

- Date and origin: 2026-12-10; agent choice following a review of the HN2 change.
- Choice and rationale: `build.page` names [src/page/module.ts](../src/page/module.ts), which registers the feed readers, the `ready.*` readers, `account`, `signedOut` and the commands, so `check` reports no `list()` or `one()` reader. [src/page.ts](../src/page.ts) adds the adapter's DOM readers to that module for the adapter tests only and is not shipped. HN's bare "No such item." or "No such user." page has no layout table, so the item and user routes wait for `ready.item`, which accepts it, and their screens say the item or user does not exist.
- Evidence and supersession: [manifest](../applet.json) `build.page`, [routes](../src/routes.ts), [adapter tests](../test/adapter.test.mjs). Supersedes the module location in decision-0009.

## decision-0028: Only Home's first pages and the account persist

- Date and origin: 2026-12-10; agent choice following a review of the HN2 change.
- Choice and rationale: the `list.stories`, `list.comments` and `list.paging` stores persist only for Home's feeds (`/`, `/news`, `/newest`, `/front`, `/newcomments`, `/ask`, `/show`, `/jobs`), and the `session` store persists; threads, profiles and other lists reload. Genesis bounds what persists at 4 MiB per applet, dropping the least recently used first, and at 7 days. Journeys: cold start, account change.
- Evidence and supersession: [data layer](../src/data/index.ts) `PERSISTED_KEYS`. Narrows decision-0017.

## decision-0029: A thread publishes the comments that fit one publish

- Date and origin: 2026-12-10; agent choice following a review of the HN1 change.
- Choice and rationale: the page publishes at most 200 comments of a thread, and only as many as fit 190,000 bytes of JSON, below the platform's 200,000-byte publish limit, so the platform never trims a thread. The rest is counted from the last comment published, and Read N more comments scrolls HN's page to the comment after it. Journeys: busy threads.
- Evidence and supersession: [item adapter](../src/adapter/item.ts) `threadOf`, `showRest`. Refines decision-0008.

## decision-0030: A long thread loads its next part inside the applet

- Date and origin: 2026-12-10; a design review of the native-feel build (the next part of a long thread opened the website), with the design chosen by the agent.
- Choice and rationale: HN puts a thread of up to several thousand comments on one page, so the next comments are already in the document the context shows. The page splits the thread into parts in page order, each within 200 comments and 190,000 bytes as in decision-0029, and publishes part 0 under the page key and part n under `<page key>#n` (`threadPartKey`; `#` never appears in a page key), at most 12 parts. `item.head` says how many parts there are and how many comments they hold. The screen watches part 0, and Load more comments opens the watch of the next part and appends its comments, with a spinner for at least 800 ms and Retry when the watch fails or takes longer than 10 seconds. Nothing navigates, so the scroll position stays and Back returns to where the person came from. Collapse and the reply links work across parts, because the screen joins them in page order. Comments past 12 parts (2,400 comments) stay on HN's page behind an explicit "Open the other N comments on the website", and HN's own next page of a thread (`&p=2`) stays its own page as in decision-0026, labelled "Next page of comments". Appending HN's next page to the same screen would need the framework to replace a context's page without remounting the screen or resetting its scroll, and feed state that outlives a document; neither exists, so the applet does not try.
- Evidence and supersession: [item adapter](../src/adapter/item.ts) `threadParts`, [HN pages](../src/page/hn.ts), [feeds](../src/shared/feeds.ts) `THREAD_PARTS`, `threadPartKey`, [item screen](../src/screens/item.tsx) `useThreadParts`, [adapter tests](../test/adapter.test.mjs). Refines decision-0029: Read N more comments on Hacker News no longer shows for a thread that fits 12 parts.

## decision-0031: Plain http links open as https

- Date and origin: 2026-12-10; a phone pass, where an `http://` link in a profile's About failed with ERR_CLEARTEXT_NOT_PERMITTED.
- Choice and rationale: outside links open in the `primary` context as the website, as the factory guides prescribe. Genesis's website view refuses cleartext pages, and `links.openExternal` takes no `http` link and never opens a browser, so the applet opens a plain `http:` link at the same address over `https:`. Most sites serve it; a site without https shows the website's own connection error instead of a blocked page. Showing cleartext pages, or handing them to a browser, would need a Genesis change.
- Evidence and supersession: [model](../src/model.ts) `openableUrl`, [frame](../src/ui/frame.tsx) `useOpenUrl`, [link tests](../test/links.test.mjs).

## decision-0032: A comment past a record's limit shows its start and the website

- Date and origin: 2026-12-10; agent choice following an engineering review (a comment larger than one record was counted, then dropped by the platform).
- Choice and rationale: the comment reader reads at most 8,000 characters of a comment, and keeps every comment record within 47,000 bytes of JSON, under the platform's 48,000-byte record limit. A comment past either keeps the start of its text that fits and is marked `tooLong`; its row then says "Comment too long to show here · Open on the website" with the website cue. The button runs `showComment`, which scrolls HN's page to the comment's row, and shows the website, where the whole text is. A thread therefore never counts a comment it does not show.
- Evidence and supersession: [reader](../src/adapter/read.ts) `fitComment`, `comment`; [item adapter](../src/adapter/item.ts) `showComment`; [comment row](../src/components/story.tsx) `TooLong`; [adapter tests](../test/adapter.test.mjs). Refines decision-0029.

## decision-0033: Screens stay mounted under the SDK stack, and taps open on the lift

- Date and origin: 2026-12-10; owner decision to adopt the SDK `ScreenStack` in the native-feel work.
- Choice and rationale: the app renders the SDK `ScreenStack` in place of the kit Stage and ghost motion. Screens under the front one stay mounted and hidden, so Back shows a feed as it was without a redraw. Because a covered screen renders once with the router's new state, every screen reads its own route through `useScreen` and its own status through `usePageStatus`, which keeps the last status of its own page. Rows and links open on the finger's lift, within 8 px and 500 ms, instead of on the WebView's late click; a selection or a press on an inner control opens nothing. Every story list fills a table of known stories in memory, and a row fills it again when pressed, so a discussion draws the story's row on its first frame and only the thread waits. The table is forgotten with the other stores when the account changes. Pull to refresh writes the indicator's style directly, with the arrow's angle in `--turn`, and skeletons breathe with one opacity animation instead of a painted shimmer.
- Evidence and supersession: [app](../src/app.tsx), [screen helpers](../src/screen.ts), [press](../src/ui/press.ts), [known stories](../src/data/known.ts), [data layer](../src/data/index.ts), [item](../src/screens/item.tsx), [pull](../src/ui/pull.tsx), [theme](../src/theme.css). Supersedes the Stage and ghost motion and the shimmer of decision-0011.

## decision-0034: Three themes, Solarized Auto by default, chosen in Settings

- Date and origin: 2026-12-10; user request ("Create 3 themes for both HN and X.com applet. Solarized theme (default), White theme and Black theme. Should be able to switch between various themes in settings."), with the palettes and the screen designed by the agent.
- Choice and rationale: the warm-paper light and dark sets are replaced by three themes. **Solarized** (the default) follows the phone's light and dark mode (Auto), or keeps Light or Dark; **White** and **Black** never follow the phone. Each keeps HN orange: Solarized orange darkened on light (`#b5410f`) and lightened on dark (`#f08a55`), burnt orange on White (`#c13f00`), HN's own `#ff6600` on Black. Solarized departs from the canonical palette for contrast only: primary text is base02 on light and base2 on dark, secondary text is `#4f666d` and `#9fadad`. Body text pairs pass WCAG AA (ink 12.05 to 19.08 on the canvas, ink-2 5.64 to 8.71, accent 5.22 to 7.15, on-accent on accent 5.22 to 7.15, toast action on toast 4.80 to 7.60); ink-3, used for icons and rank numbers, passes 3:1 (3.30 on White's surface at the lowest). White's canvas and cards are both white and separate through hairlines and the shadow. The choice is chosen on a new Settings screen (Me › Settings) with live swatch cards drawn in each theme's own tokens and an Auto, Light, Dark control under Solarized, and applies on the tap with no Save button. It is stored as one document (`settings`/`app`, `{ theme, solarized }`) in applet storage, so the manifest declares `capabilities.storage`; a browser-storage copy (`hn.theme.1`) is applied before Genesis connects, so the first frame is already in the theme, and the stored document wins and rewrites the copy when they differ. A failed write puts the previous theme back with "Couldn't save the theme". Nothing stored is lost, because the applet had no theme choice. The shell accent becomes Solarized orange `#cb4b16`; the system bars still follow the phone, so White on a dark phone or Black on a light one shows the phone's bars (the SDK has no call to change them).
- Evidence and supersession: [theme](../src/theme.css), [themes](../src/ui/themes.ts), [settings](../src/settings.ts), [Settings screen](../src/screens/settings.tsx), [Me](../src/screens/me.tsx), [main](../src/main.tsx), [manifest](../applet.json), [theme tests](../test/themes.test.mjs). Supersedes the warm-paper colours of decision-0002 (its type, density and orange identity stay) and the accent `#ff6600` of decision-0023.

## decision-0035: The launcher icon is the site's mark full bleed, without the gradient

- Date and origin: 2026-12-11. The developer found the ember gradient frame around every applet icon odd and asked for it to go.
- Choice and rationale: `shell.icon` is [assets/icon.png](../assets/icon.png), 512 × 512 and opaque: Y Combinator's favicon tile filling the whole square, its own tile color (#FF6600) to the edges, the glyph at the same size relative to the tile as before. Genesis rounds and masks the icon itself, so the art carries no frame, corner or shadow of its own.
- Evidence and supersession: [icon](../assets/icon.png). Supersedes decision-0023.

## decision-0036: Shared gesture handling

2026-12-14. The owner requested smoother interactions while data arrives. Use the SDK for tap identity, press feedback, cancellation and pull thresholds. Keep the screen's own refresh operation, indicator and navigation. A second finger, nested button or cancelled drag must never activate a row. Check on a physical phone before release.

## decision-0037: Bounded reads

2026-12-14. Use the shared mutation scheduler for HN and search. Reconnect when the layout table changes. Only a response matching the selected query, page, product and ranking can replace the DOM fallback.

## decision-0038: Action evidence

2026-12-14. Preserve the draft when a destination cannot prove authorship. Require a matching live account and exact item before a vote. A changed arrow alone does not confirm a server write.

## Account changes during actions

2026-12-14. Keep a separate draft per account and for guests. Preserve unassigned legacy drafts without displaying them. Keep receipts when deletion fails and acknowledge only the displayed submission. All copies of an item share one pending vote.

## Submission evidence and sign-out

2026-12-14. Invalidate watches and old actions on account changes. Sign out only once from a verified account. Keep the draft after redirects that could indicate an existing story. Show recovered confirmations separately.

## Command admission and receipt lookup

2026-12-14. Check pending submission results before navigation. Require the active account at command entry and again before each effect.


## Account and delivery boundaries, 2026-12-14

Use the SDK's ordered watch stream. A slow UI must not skip intermediate dependent patches. Keep account changes separate from refreshes. Only a result tied to the same operation and owner may clear a pending action. Uncertain actions require checking the site before trying again.

## 2026-12-14 · Foreground work

Load comment bodies around the measured viewport while keeping the ordered comment ids for Back and More.

## decision-0039: Paper, a warm neutral theme, is the default

- Date and origin: 2026-12-15; the user's screenshots for the redesign. Token values chosen by the agent from them.
- Choice and rationale: a `paper` theme (Auto, Light, Dark) with an off-white page, white cards, hairline rules and an orange-red accent, system sans text and monospace meta, is the default for anyone without a stored choice. Solarized, White and Black stay in Settings and a stored choice is kept, because decision-0034 was an explicit user request. Row, chip, card and badge shapes are shared by all themes. A Text size choice joins Settings.
- Evidence and supersession: the eight screenshots. Supersedes the default of decision-0034 and the Verdana type of decision-0002; the three themes of 0034 stand.

## decision-0040: Four tabs; Post opens from Home's header

- Date and origin: 2026-12-15; the user's Home screenshot.
- Choice and rationale: the tab bar is Home, Search, Saved, Me. Post is a pushed screen opened by + in Home's header, with its draft, leave guard and sign-in return unchanged. The sliders button opens an options sheet (Refresh, Settings, Text size). Headers of pushed screens show a Back control as drawn; Android Back is unchanged.
- Evidence and supersession: screenshot of Home. Supersedes the five tabs and "no Back arrow" of decisions 0001 and 0012; the rest of both stands.

## decision-0041: A screen shows only what its page serves

- Date and origin: 2026-12-15; agent choice under the rule that the applet sends no request of its own, and the brief to use real available data.
- Choice and rationale: parts of the screenshots with no source on the page in view are left out, not invented or fetched: text excerpts on HN's Ask list, Submissions and Comments counts on a profile, the comment sort, the unread badge on Me, an article's byline and read time. Search rows do show an excerpt, since Algolia's response carries the text.
- Evidence and supersession: [model](../src/model.ts) `Story`, `UserData`; HN's `/ask` and `/user` pages. Supersedes none.

## decision-0042: Row actions by long press and swipe

- Date and origin: 2026-12-15; the user's action sheet screenshot. Mapping of unavailable items by the agent.
- Choice and rationale: a long press on a story row opens a sheet screen with Upvote or Unvote, Save to folder, Share, Copy link, Open article, View on HN, Hide and Flag; swipe right votes and swipe left opens Save. "Open in browser" is Open article in the same context, because `links.openExternal` does not open browsers. Hide and Flag are new commands that click HN's own links under the `setVoted` guard, shown only where HN's row offers them; Hide offers Undo where HN shows `un-hide`, and Flag asks first. Votes keep decision-0038.
- Evidence and supersession: [interactions](../factory/common/actions.md) Share and Open in another app; [module](../src/page/module.ts) `setVoted`. Supersedes none.

## decision-0043: Profile tabs are the routed lists

- Date and origin: 2026-12-15; the user's Profile screenshot; agent choice of mechanism.
- Choice and rationale: the context shows one page, and `/user` carries no list. The strip's tabs open `/submitted`, `/threads` and `/favorites`; those screens draw the profile head from the kept `user.profile` value and switch with a replace. On `/user` no tab is selected and About fills the body. No hidden second page is loaded to fill a default tab.
- Evidence and supersession: [routes](../src/routes.ts). Supersedes none.

## decision-0044: No article reader; the Reader look is for HN's own text

- Date and origin: 2026-12-15; the brief's instruction not to add article origins. Needs the user's confirmation, since the Reader screenshot shows an outside article.
- Choice and rationale: article links keep opening the website in the same context. The Reader typography, kicker and Text size apply to a story's own text and to HN's information pages. Reading articles would need each article's origin in the manifest or a fetching service, which is outside this task.
- Evidence and supersession: [manifest](../applet.json) origins. Supersedes none.

## decision-0045: Replies are written in the applet

- Date and origin: 2026-12-15; the user's Reply screenshot.
- Choice and rationale: a `reply` screen over HN's `/reply?id=` page, and over an item page's own comment form for a story, with the draft kept per parent in local storage. `sendReply` fills HN's text area and submits HN's form, under the rules of `sendPost` and decisions 0037 and 0038: live account, exact parent, no replay, draft kept on an unknown outcome. HN's page stays one tap away as the fallback. The toolbar offers italic, code and link, which is all HN formats.
- Evidence and supersession: [actions](../src/data/actions.ts) `sendPost`. Supersedes Reply and Add a comment showing the website by default (decision-0013 cue stays on the fallback).

## decision-0046: Search matches the search site, in its own lazy context

- Date and origin: 2026-12-15; the user's request for parity with mobile `hn.algolia.com`, and the live site as explored: top stories on an empty query, search as you type, types All, Stories, Comments, Ask HN, Show HN, Launch HN, Jobs and Polls, Popularity or Date, All time, Last 24h, Past week, Past month, Past year or a custom range, numbered pages and the Algolia attribution.
- Choice and rationale: all of it, read from the site's own Algolia responses as today (decision-0007), with attribution of each response extended to type, sort and range. Search moves to a lazy `search` context so that opening the tab shows top stories without taking Home off its feed, and so typing can drive the site's own router with same-document navigation. It is the applet's second context and the only extra one; hits open inside it. The site's settings page (hits per page, default filters) is not copied.
- Evidence and supersession: [page search](../src/page/search.ts); [navigation](../factory/common/navigation.md). Supersedes the single context of decision-0024 for search only, and the two types and two sorts of decision-0007.

## decision-0047 · Use the existing session for results and discussions

2026-12-15, implementation review, supersedes the second context in 0046. Feed stores, guarded writes, article state and replies all belong to primary. Keep one history and replace the current results entry while typing. Mount the input above the changing entry so the keyboard stays open. Let the site load a fresh document for each settled query. For date filters and special categories rely on the original document's rendered results where response metadata cannot prove the exact filters. Hand the reviewed reply draft to HN for final submission. Preserve existing account and target checks.

## decision-0048 · Open the first profile tab

2026-12-15, emulator comparison with the Profile reference. HN serves the profile and submissions separately. After verifying the user and the active route, replace the profile with its submissions and retain the profile header. Changing lists replaces that same entry. Back returns to the referring page. This updates decision 0043, which left the area below the tabs empty until a tap.

## decision-0049 · Compact rows and four palettes

2026-12-16, user request and inspection on an Android phone. Revision 29 showed six complete stories. Use the phone's Roboto Medium for story titles, reduce the title size and combine metadata where it fits. Keep the larger reading scale separate. Replace Paper and White with Light and Dimmed, keep Solarized's modes and make Lights out backgrounds black. Preserve existing white, black and solarized storage keys. Map an earlier Paper choice to Light or Dimmed according to its resolved appearance. Supersedes the palette and story type in 0039.

## decision-0050 · Embedded Kotlin applet

2026-12-21. Move the foreground to Compose in a standalone Android app. Keep the website readers and command guards in TypeScript so they run in the document that owns the controls. The hosted release at 589d188 remains the comparison source. The old 0.0.5 kit targets a different protocol. Use the local 0.8.0 Kotlin Factory kit, index SHA-256 61f323a87328d2e0c6e7b1c174e5afa97fbadb6cee5d8354e10fce60d509d512. The index contains the per-file digests.

## decision-0051 · Explicit Standalone runtime

2026-12-21. The app build selects provider-embedded alongside sdk-kotlin. The SDK no longer brings in an implementation. Keep the existing Standalone package name and session storage. The application still owns the browser and the bookmarks service. A Lite distribution needs independent verification before it is available.

## decision-0052 · Public link entry

2026-12-21. Accept HTTPS VIEW intents for public item and profile paths with one validated identifier. Do not send arbitrary inbound URLs to the signed-in browser. Ignore numeric comment fragments when opening the parent discussion. Restored navigation takes precedence over the launch intent. Android may continue to use the default browser unless the user chooses this app.

## decision-0053 · Reuse the active window for incoming links

2026-12-21. Use a single task for public links so opening a second story or profile reuses the app session. Validate new intents with the cold-start parser. Preserve an active website, editor or unresolved action and refuse a new link if unsaved changes cannot flush. A link that arrives before the session is ready reloads on attachment.

## decision-0054 · Keep runtime choice out of product code

2026-12-21. Build Standalone and Lite from one source tree. A separate Lite application ID prevents an upgrade from silently changing the runtime or transferring account state. This means a second sign-in and separate local data. Keep Standalone as the normal development check, select Lite for service changes and require both for release verification.

## decision-0055 · One name, and a badge on the Lite icon

2026-12-22, user request. Both builds are named Hacker News. Lite uses the renderer in the Moksha app, and its icon has a small Moksha logo at the bottom right to show that. Standalone keeps the plain icon. The separate application IDs from decision 0054 stay, so both can be installed and keep their own data. Supersedes the "Hacker News Lite" label.

## decision-0056 · Back leaves the website first

2026-12-22, phone finding. While the website is showing, Back returns to the applet, as Return to applet does. Before, Back changed the applet's route behind the visible website, which loaded the front page in it. Pages opened inside the website are not walked one by one.

## decision-0057 · Mark developer builds, and let people hide the badge

2026-12-22, user request. Developer builds are named Hacker News (Dev). Release builds stay Hacker News. The Lite badge sits in the bottom right corner of the icon. It is a white wheel on maroon in release builds and a maroon wheel on white in developer builds, which follows the two Moksha icons. Moksha can hide the badge. Lite declares one launcher alias with the badge and one without it, and the SDK enables one of them. A launcher may remove the home screen shortcut when the alias changes. Extends decision-0055.

## decision-0058 · Show the website above a lowered applet

2026-12-23, user request. A website page, whether opened by a link or needed for sign-in, forms and review, appears above the applet, which lowers into a sheet at the bottom of the screen. The page is shown once it has painted. The platform draws this for every applet. An outside link opens in its own page and never in the signed-in Hacker News context. A link that turns out to be a file asks before another app opens it. Extends decision-0056: Back still closes the website at once, whatever was opened inside it.

## decision-0059 · Keep read pages in memory

2026-12-23, user request. Going back shows the page as it was and refreshes it quietly. Kept pages live in memory only, belong to one account and are dropped when the account changes, including one that is on screen at that moment. This changes the earlier rule for personalized order, which may now be kept for the same account while the app is open. Action flags, form values and private routes are still never kept.

## decision-0060 · Save at once, explain afterwards

2026-12-23, user experience review. Swiping a story to the left saves it immediately and then offers a note or folder. In Saved, the bookmark on a row removes the story and offers Undo. Before, saving opened a form first and the saved row had no visible way to remove it.

## decision-0061 · Return after sign-in

2026-12-23, user experience review. When sign-in reaches the page that ends it, the website lowers by itself and the applet checks the account. The account proof stays locked while the website is visible, as before. Closing the website by hand works the same way at any time.

## decision-0062 · Placeholders and motion

2026-12-23, user request. A loading screen shows dimmed bars in the layout of the rows that will replace them, together with anything already known, such as the story title. Moving between pages slides, and switching tabs fades. The applet follows the system setting that removes animations.

## decision-0063 · Open the article from the row, act from a tray

2026-12-23, user request. A story row opens the discussion, including a tap on its title, which used to open the article. The article has its own button at the right, where the comments icon was. Vote, comments, bookmark, share and story actions sit in an evenly spaced line under the title. Swipes and the long press stay as shortcuts. The bookmark and vote no longer depend on a gesture people have to discover. Extends decision-0060.
