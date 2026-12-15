# Review: Hacker News redesign and Algolia search

- Problem ID: hn-redesign-search
- Problem: Hacker News redesign and Algolia search
- Spirit animal: 🦊 Fox
- Workspace: `nirvana-applets/hacker-news`, branch `feat/hn-redesign-search`, reviewed commit `89f465cf703499286a075c3e48ed01addb99caa6` against `origin/develop` `ac1e0246b4c51960788252c33b803d9e2f1a4622` (38 files, +1568/−264)

Scope: a read of the diff only. No build, typecheck, test or device run was made for this review, and no code was changed. The branch moved on to `cf8b592` during the review; that commit is not covered. Lines refer to the reviewed commit.

Findings marked **verify** rest on how Hacker News or the router behaves and need a signed-in device check before a fix is chosen.

## High

### H1. Hide and Flag can never report success, and Undo can never run

`src/adapter/moderation.ts:22-27`, `src/components/moderation.tsx:138-150`

`linkFor(row, operation, true)` looks for a link whose path is `/unhide` or `/unflag`. Hacker News writes both inverse controls on the same path as the action, with `un=t` in the query (`hide?id=…&un=t&auth=…`, text "un-hide"; `flag?id=…&un=t&auth=…`, text "unflag"). So:

- the dry-run check after the click never finds the inverse, and every hide or flag that worked ends as `unknown` ("Check Me › Hidden to verify this change");
- "Story hidden" with Undo and "Story flagged" are unreachable;
- `act("Hide", true)` throws "No verified control" even where the un-hide link is on the page.

On a list page there is a second cause (**verify**): the hide link is handled by the site's own script, which removes the row without loading a document, so `page.state.generation === generation` returns `unknown` before the dry run, and `current()` would throw anyway because the row is gone.

Fix: match the inverse by path `/<operation>` plus `un=t`, and require the plain control to have no `un`. For a hide on a list, treat "the row left this same document after the verified click" as its own confirmation, or keep the honest `unknown` text and drop the Undo promise.

### H2. A pause after a space deletes the space while typing

`src/screens/search.tsx:89-97`

`apply()` sets `editing.current = false` and navigates to a URL built from `query.trim()`. When `current.query` then changes, the effect on line 89 writes the trimmed query back into the field. Typing `rust ` and pausing 320 ms turns the field into `rust`, so the next word joins the first (`rustlang`). The same happens with a leading space.

Fix: never write `current.query` over the field while it has focus; resync only on Back, on a filter change from outside the field, or when the trimmed field differs from the URL's query.

### H3. Each pause in typing loads a new document and blanks the results

`src/screens/search.tsx:38`, `:102`, `src/page/search.ts:13`

Every 320 ms pause replaces the page with a fresh load of the search site, and `ResultsScreen` shows `ResultsSkeleton` whenever the view is `loading`. The plan asked for the previous results to stay while the next query loads. The result is a skeleton flash per pause, on a page that is heavy to load.

Decision 0047 accepts the fresh document, so the fix is on the screen: keep the last hits (dimmed, or with the header's busy state) while the replacement loads, and show the skeleton only for the first search.

`TAP_WAIT_MS` dropped from 3000 to 450. On a slow connection the DOM reader now starts before the first response, so story and comment searches can publish twice (DOM, then tap). **Verify** that this does not flicker or reorder rows.

### H4. The vote control in a list row is a small target between two navigation targets

`src/components/story.tsx:208-215`, `src/components/story.css:28-38`

`.story-points`, the saved tag and `•••` sit in `.story-facts` with `line-height: 1rem` and no minimum height, so the upvote button is about 16 px tall. It lies beside the submitter link (opens a profile) and inside the row (opens the discussion). A miss navigates, and a near miss on the row casts a vote. The applet rules ask for 48 px targets, and a write deserves the most care.

Related, same rule: `.search-filter` 38 px, `.chip` 36 px (Home 44), `.search-pages button` 44, `.discussion-tools button` 44, `.collapse-comment` 44, comment action buttons 40, `.reply-head button` 44, `.reply-tools button` 40×44, `.discussion-next` 44.

## Medium

### M1. Search lives in Home's history, so Home loses its place — verify

`src/app.tsx:138-146`

The Search tab pushes the search URL onto `primary`. The Home tab then calls `select("primary")` on the context that is already active, which returns it to its start page: the feed chip and scroll position are gone, and each Home → Search round trip adds an entry. Decision 0047 chose one context, but the plan's "Home is untouched after using Search" no longer holds. If that is accepted, record it in the decision; otherwise Home should go Back to the entry under the search.

From Saved or Me (overlay depth 1) the Search tab calls `navigate({ context, url })`. **Verify** that the overlay closes; if it stays, the tab appears to do nothing.

### M2. Swipe to vote is a write from a hand-made gesture

`src/components/storyActions.tsx:50-100`, `src/components/story.tsx:189`

- The gesture is built from raw pointer events per row; the applet rules ask for the shared input handlers.
- It calls `vote.toggle`, so a right swipe on a voted story removes the vote under a label that says "Vote".
- There is no undo and no confirmation, and 76 px is a short travel for a write. **Verify** against the system back gesture at the left edge and against horizontal chip scrolling.

Suggest: swipe right only casts a vote (never removes one), label by state, toast with Undo.

### M3. The reply draft outlives a submitted reply

`src/screens/reply.tsx:62-87`

Nothing observes the result on Hacker News, and the draft is never removed. After the person submits on the site and taps Done, the editor returns with the same text, "Draft saved" and Review enabled, and the same text reappears on the next reply to that parent. Clear the draft once the item page shows the account's new comment under that parent, or add an explicit Discard.

Also in this flow:

- Review moves `primary` to the comment's own page (`page.navigate(itemUrl(parent))`). After Cancel the screen under Reply is that comment's Thread, not the discussion the person was reading, and its scroll position is lost.
- `ReplyScreen` renders a bare notice with no header and no Back when the session is missing (`reply.tsx:15-17`), including while the session is still loading after a restore.
- `textarea disabled={busy}` drops focus and the keyboard during Review.

### M4. The removed `search` screen has no redirect — verify

`src/app.tsx:24-27`, `src/routes.ts:37`

`search` left `SCREENS` and `OVERLAY_SCREENS`. A restored 0.5.0 state whose overlay root is `search` makes the Search tab current, draws nothing and shows no tab bar. The plan (step 10) kept it as a redirect. Either map `search` to a component that navigates to `searchUrl(TOP_SEARCH)`, or confirm that overlay state is not restored across versions.

### M5. A comment's Thread page has no Refresh control

`src/screens/item.tsx:251-252`

Stories get Refresh in the sheet. For `data.comment` the header shows neither the menu nor `RefreshButton`, so pull to refresh is the only way.

### M6. Filters that need the drawn page lose data

`src/page/search.ts:154`, `src/adapter/search.ts:25-63`

All, Ask HN, Show HN, Launch HN, Jobs, Polls and every date range are read from the DOM only. That path gives no `pages`, so `Pages` (`search.tsx:61`) can show at most the next page, and no excerpt. It also depends on `.SearchResults .NoResults` and `.SearchFilters_meta` matching the live site; if `.NoResults` is wrong, an empty search stays a skeleton. **Verify** each type and one date range on device, including an empty result.

The plan's pagination (first, a window of five, last) is not built: no first or last jump.

### M7. Custom date fields do not follow the URL

`src/screens/search.tsx:82-83`, `:135`

`from` and `to` are read once. After Back, or after another custom range arrives through the URL, "Edit dates · from – to" shows the earlier dates.

## Low

- `src/screens/item.tsx:249` and `src/components/story.tsx:133`: "Sign in to comment" and "Sign in to upvote" open the website without the website cue.
- `src/components/moderation.tsx:160`: Hide asks for confirmation; the plan made Hide immediate with Undo and kept the question for Flag.
- `src/components/story.tsx:119-122`: "View on HN" calls `open(discussion)` and `viewWebsite()` in the same tick, so the website can appear on the previous page. **Verify.**
- `src/screens/item.tsx:280`: the heading still ends in "· Top"; decision 0041 left the sort label out.
- `src/screens/search.tsx:47`: the count reads `N results · 0.003 seconds`; the site writes `N results (0.003 seconds)`. "Powered by Algolia" is plain text, not the site's "Search by Algolia" link.
- `src/screens/info.tsx:23`: every information page is titled "Reader".
- `src/components/story.css:12`, `src/screens/discussion.css:43`, `src/screens/profile.css:19-20`, `src/screens/reader.css:10`, and the rail colours in `src/screens/discussion.tsx:65`: fixed colours outside the theme tokens. Check the Paper dark, Solarized dark and Black themes.
- `src/settings.ts`: `data-text-size` is set only after storage loads, so a Large or Small choice shows at Default for the first paint.
- `src/screens/feed.tsx:168` (loading view of a profile list): the skeleton sits inside an extra `.screen`. **Verify** there is one scroller and one padding.
- `applet.json:29`: `shell.accent` is still `#cb4b16`; the plan sets it to the Paper accent (`#c53f05` in the theme).

## Records

- `.specs/current.md` still says "Status: planned, nothing implemented" and "Verification to run (none done)". The routes, screens and interactions tables describe 0.5.0: five tabs with Post, the `search` and `post` overlay roots, Add a comment through `showCommentForm`, no Back arrow. The risk note still describes the second context of decision 0046, which 0047 replaced. The data table has no `textSize`. Plan step 11 is open.
- The three changelog entries report tests and typecheck as passing and leave every device check as "recorded separately". None of the checks marked **verify** here has a record.

## Checked and found sound

- The Search header's Refresh reloads the page: `RefreshButton` falls back to `reload()` when it has no handler.
- `mergeChoice` accepts `paper`, and a stored Solarized, White or Black choice is kept.
- `prepareReply` returning `{ satisfied: true }` reaches the applet as `observed`, so a second Review does not fail.
- Typing uses `prefix=true` and Enter `prefix=false`, as the search site does.
- A tapped response is published only when its query, page, index and tags match the document's own search key, so a late response cannot fill another search.
- Moderation commands require the account in `allowCommand`, match one signed link in the story's own subtext, and guard the click on the same element and `href`.
- The three dropdown filters match the mobile search site's own controls.
