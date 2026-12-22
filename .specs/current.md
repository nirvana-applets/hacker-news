# Hacker News for Android

The applet lets someone read stories and discussions, search, keep a private reading list and interact with Hacker News through its website. Kotlin and Compose draw the screens. The page adapter reads the websites and describes the controls used for actions. [The manifest](../android/moksha.json) defines the applet ID, contexts, routes, feeds, commands and service.

## Installation

Standalone runs independently. Lite connects to the renderer in Moksha after consent. Both are named Hacker News. Dev builds add "(Dev)". Only Lite has the small Moksha badge, which the user can hide in Moksha. Each package owns its website sessions, saved stories, settings and drafts. Never assume switching packages transfers data.

## Follow a journey

| Journey | Source and behavior |
| --- | --- |
| Home and discussion | [The page entry](../android/page.ts) starts [the adapter](../src/page/module.ts). [HN readers](../src/page/hn.ts) extract stories and comments. [MainActivity](../android/src/main/java/applet/MainActivity.kt) connects feeds, routes and history to [News](../android/src/main/java/applet/News.kt) and [Discussion](../android/src/main/java/applet/Discussion.kt). Check item identity and scroll restoration on Back. |
| Search | [Search](../android/src/main/java/applet/Search.kt) uses the lazy Algolia context and [its own reader](../src/page/search.ts). Keep query, filters and page together. A new page starts at the top. Back restores the previous visit. A late response must not replace a newer query. |
| Save | [Library](../android/src/main/java/applet/Library.kt) calls the local library service. [The service builder](../tools/service.mjs) verifies the companion revision and packages the bookmarks module. Check persistence after reopening the same installation. Saving locally does not vote or favorite on the website. |
| Post, reply and account actions | The primary context owns the Hacker News session. [Actions](../android/src/main/java/applet/Actions.kt) and [Composer](../android/src/main/java/applet/Composer.kt) coordinate with [forms](../src/page/forms.ts) and [evidence](../src/page/evidence.ts). Verify the account, document and target. Reconcile a pending receipt before any retry. Never submit on restoration. |
| Sign-in and unsupported pages | Let the user use the website. On return recheck the active account before showing private rows or enabling a write. A search result cannot authorize an action in the primary context. |

## Acceptance

Run [source and device checks](../README.md#local-build) for the affected journeys. Distinguish a source check, a controlled fixture, a live public read and a signed upgrade. Use controlled pages for all writes. Include a changed account, interrupted action, offline refresh and large text where applicable.

The [comparison ledger](acceptance.archive.md#native-migration-acceptance) preserves case IDs, observations and open comparisons. Use its original evidence for historical comparisons only. New decisions belong in [decisions](decisions.md). Record results and remaining gaps in .changelog. Do not change published artifacts or generated kit files by hand.
