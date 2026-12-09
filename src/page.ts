import { definePageModule, value } from "@nirvanacp/sdk/page";
import { ORIGIN } from "./model.ts";
import { accountProfile, signOut } from "./adapter/account.ts";
import { feedComments, loadMore, more, stories } from "./adapter/feed.ts";
import { infoAccount, infoReady, sections } from "./adapter/info.ts";
import { head, itemComments, rest, showCommentForm, showRest } from "./adapter/item.ts";
import { hnPage, loginForm, setVoted } from "./adapter/read.ts";
import { results, searchMore, searchReady, total } from "./adapter/search.ts";
import { form, setField, submit, submitAccount, submitReady } from "./adapter/submit.ts";
import { profile } from "./adapter/user.ts";
import { feedReaders, start } from "./page/start.ts";

/**
 * What the page shows about the account: the name while signed in, `false` while signed out and
 * `null` on a page that says nothing, such as the search site or a page still loading.
 */
export function accountEvidence(doc: Document): string | false | null {
  const href = doc.location?.href ?? "";
  let url: URL;
  try { url = new URL(href); } catch { return null; }
  if (url.origin !== ORIGIN || doc.readyState === "loading") return null;
  // HN's bare login page has no top bar, so the form itself says the person is signed out.
  if (loginForm(doc)) return false;
  if (url.pathname === "/submit" || url.pathname === "/r") return submitAccount(doc);
  return infoAccount(doc);
}

/**
 * The page module: the feeds `start` publishes from each page, the value readers the router and
 * the account watch read, and the commands the screens invoke. Every read stays inside the page
 * it runs in; HN's own links and forms carry the account's tokens, which never leave it. The DOM
 * readers after the feeds are the ones the adapter tests read.
 */
export default definePageModule({
  start,
  readers: {
    ...feedReaders,
    "ready.hn": value(hnPage),
    "ready.info": value(infoReady),
    "ready.submit": value(submitReady),
    "ready.search": value(searchReady),
    account: value(accountEvidence),
    signedOut: value(doc => accountEvidence(doc) === false),
    stories,
    "feed.comments": feedComments,
    more,
    story: head,
    "item.comments": itemComments,
    rest,
    profile,
    sections,
    form,
    results,
    total,
    "search.more": searchMore,
    "account.profile": accountProfile,
  },
  commands: {
    setVoted: ({ document }, args) => setVoted(document, args),
    loadMore: () => loadMore(),
    showRest: ({ document }) => showRest(document),
    showCommentForm: ({ document }) => showCommentForm(document),
    setField: ({ document }, args) => setField(document, args),
    submit: ({ document }) => submit(document),
    signOut: ({ document }) => signOut(document),
  },
});
