import type { PageRecordInput, PageRuntime } from "@nirvanacp/sdk/page";
import { accountProfile } from "../adapter/account.ts";
import { feedComments, more, stories } from "../adapter/feed.ts";
import { sections } from "../adapter/info.ts";
import { head, threadOf } from "../adapter/item.ts";
import { entityPage, loginForm, moreLink } from "../adapter/read.ts";
import { FORM, form } from "../adapter/submit.ts";
import { profile } from "../adapter/user.ts";
import { FEEDS, THREAD_MAX, type ItemValue, type PagingValue, type SessionValue } from "../shared/feeds.ts";

/** The records of rows that read; a row that does not read, or repeats a key, is left out. */
function records<T>(rows: Iterable<Element>, read: (row: Element) => T | null): PageRecordInput[] {
  const out: PageRecordInput[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const value = read(row);
    if (value === null || !row.id || seen.has(row.id)) continue;
    seen.add(row.id);
    out.push({ key: row.id, value });
  }
  return out;
}

const moreOf = (doc: Document) => {
  const link = doc.querySelector("a.morelink");
  return link ? more.read(link) : null;
};

/**
 * What the top bar says about the account, or null on a page that says nothing: the submit pages
 * and the static guidelines and FAQ have no top bar. The same evidence as the `account` reader.
 */
function sessionOf(doc: Document): SessionValue | null {
  if (loginForm(doc)) return false;
  const path = doc.location.pathname;
  const main = doc.querySelector("#hnmain");
  if (!main || path === "/submit" || path === "/r") return null;
  return accountProfile.read(main) ?? false;
}

/**
 * Reads an HN page once and publishes what it shows under `key`, using the adapter's read
 * functions. Each page fills the feeds of its kind: a list, an item, a profile, an information
 * page or the submit form. The session feed follows the top bar on every page that has one.
 */
export function publishHn(page: PageRuntime, doc: Document, key: string) {
  const path = doc.location.pathname;
  const session = sessionOf(doc);
  if (session !== null) page.feed(FEEDS.session).set(session);

  // An item or profile publishes once HN's layout or its bare "No such" answer is there; a
  // missing one publishes nothing, so the screen can say so.
  if ((path === "/item" || path === "/user") && !entityPage(doc)) return;
  if (path === "/item") {
    const table = doc.querySelector("table.fatitem");
    const tree = doc.querySelector("table.comment-tree");
    // Exactly the comments that fit one publish, so the platform never trims the thread and the
    // rest is counted from the last comment shown.
    const thread = tree ? threadOf(tree, THREAD_MAX) : { comments: [], rest: null };
    const value: ItemValue = {
      head: table ? head.read(table) : null,
      rest: thread.rest,
      more: moreOf(doc),
    };
    page.feed(FEEDS.item, key).set(value);
    page.feed(FEEDS.thread, key).publish(thread.comments, { complete: value.more === null && value.rest === null });
    return;
  }
  if (path === "/user") {
    const box = doc.querySelector("#bigbox");
    page.feed(FEEDS.profile, key).set(box ? profile.read(box) : null);
    return;
  }
  if (path === "/submit" || path === "/r") {
    const element = doc.querySelector(FORM);
    page.feed(FEEDS.form, key).set(element ? form.read(element) : null);
    return;
  }
  if (["/formatdoc", "/newsfaq.html", "/newsguidelines.html", "/lists", "/leaders"].includes(path)) {
    page.feed(FEEDS.info, key).set(sections.read(doc.documentElement));
    return;
  }
  const main = doc.querySelector("#hnmain");
  if (!main && !loginForm(doc)) return;
  const link = doc.querySelector("a.morelink");
  const paging: PagingValue = { more: link ? moreLink(link) : null };
  const complete = paging.more === null;
  page.feed(FEEDS.stories, key).publish(main ? records(main.querySelectorAll(stories.items), stories.read) : [], { complete });
  page.feed(FEEDS.comments, key).publish(main ? records(main.querySelectorAll(feedComments.items), feedComments.read) : [], { complete });
  page.feed(FEEDS.paging, key).set(paging);
}
