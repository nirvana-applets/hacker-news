# Hacker News for Android

The applet lets someone read stories and discussions, search, keep a private reading list and interact with Hacker News through its website. Kotlin and Compose draw the screens. The page adapter reads the websites and describes the controls used for actions. [The manifest](../android/moksha.json) defines the applet ID, contexts, routes, feeds, commands and service.

## Installation

Standalone runs independently. Lite connects to the renderer in Moksha after consent. Both are named Hacker News. Dev builds add "(Dev)". Only Lite has the small Moksha badge, which the user can hide in Moksha. Each package owns its website sessions, saved stories, settings and drafts. Never assume switching packages transfers data.

## Follow a journey

Screens share [controls and spacing](../android/src/main/java/applet/Kit.kt) across all four themes. Loading rows keep their final layout and show known details such as the story title immediately. Pages slide and tabs fade unless system animations are off. Reselecting a top-level tab scrolls to the top or focuses the query on Search.

On Back, the applet can show a previously read page at its old position while it refreshes. It restores an in-memory preview only for the same account and only within 15 minutes of the original read. Previews exclude private routes, action flags and form values. Changing accounts clears them, including the preview on screen.

| Journey | Source and behavior |
| --- | --- |
| Home and discussion | [The page entry](../android/page.ts) starts [the adapter](../src/page/module.ts). [HN readers](../src/page/hn.ts) extract stories and comments. [MainActivity](../android/src/main/java/applet/MainActivity.kt) connects feeds, routes and history to [News](../android/src/main/java/applet/News.kt) and [Discussion](../android/src/main/java/applet/Discussion.kt). Check item identity and scroll restoration on Back. |
| Search | [Search](../android/src/main/java/applet/Search.kt) uses the lazy Algolia context and [its own reader](../src/page/search.ts). Keep query, filters and page together. A new page starts at the top. Back restores the previous visit. A late response must not replace a newer query. |
| Story rows | [Each row](../android/src/main/java/applet/News.kt) opens its discussion. The button at the right of the title opens the article, and a text post has no such button. Under the title sit the vote with its score, the comments with their number, the bookmark, share and story actions, evenly spaced. An item the page does not offer is left out. The vote opens sign-in when signed out. Search and Saved only show a score. The site and author above the title are links, and their touch areas stop at the title. |
| Save | [Library](../android/src/main/java/applet/Library.kt) calls the local library service. [The service builder](../tools/service.mjs) verifies the companion revision and packages the bookmarks module. Tap the bookmark under a story, or swipe the story to the left, to save it immediately, then optionally add a note or choose a folder. In Saved, tap the bookmark to remove the story. Undo restores it. Check persistence after reopening the same installation. Saving locally does not vote or favorite on the website. |
| Post, reply and account actions | The primary context owns the Hacker News session. [Actions](../android/src/main/java/applet/Actions.kt) and [Composer](../android/src/main/java/applet/Composer.kt) coordinate with [forms](../src/page/forms.ts) and [evidence](../src/page/evidence.ts). Verify the account, document and target. Review posts and replies on the website. Reconcile a pending receipt before any retry. Never submit on restoration. |
| Sign-in and unsupported pages | The platform lowers the applet into a sheet once the site has painted. Sign-in returns automatically when the site reaches the requested destination. Closing the site also returns to the applet. Recheck the account on return before showing private rows or enabling a write. A search result cannot authorize an action in the primary context. |
| Outside links | Links open above the same sheet in a separate browser page without the Hacker News session. A file offer requires a tap before another app opens. Back dismisses the offer first, then closes the page without retracing website history. |

## Acceptance

Run [source and device checks](../README.md#local-build) for the affected journeys. Distinguish a source check, a controlled fixture, a live public read and a signed upgrade. Use controlled pages for all writes. Include a changed account, interrupted action, offline refresh and large text where applicable.

The [comparison ledger](acceptance.archive.md#native-migration-acceptance) preserves case IDs, observations and open comparisons. Use its original evidence for historical comparisons only. New decisions belong in [decisions](decisions.md). Record results and remaining gaps in .changelog. Do not change published artifacts or generated kit files by hand.
