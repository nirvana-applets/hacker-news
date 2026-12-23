import type { PageRecordInput, PageRuntime } from "@nirvanacp/moksha/page";
import { accountProfile } from "../adapter/account.ts";
import { feedComments, more, stories } from "../adapter/feed.ts";
import { sections } from "../adapter/info.ts";
import { head, threadParts } from "../adapter/item.ts";
import { account as mainAccount, entityPage, loginForm, moreLink } from "../adapter/read.ts";
import { FORM, form } from "../adapter/submit.ts";
import { profile } from "../adapter/user.ts";
import { FEEDS, THREAD_MAX, THREAD_PARTS, threadPartKey, type ItemValue, type PagingValue, type SessionValue } from "../shared/feeds.ts";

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
  if (!main || ((path === "/submit" || path === "/r") && !main.querySelector("#me"))) return null;
  const owner = accountProfile.read(main);
  if (owner) return owner;
  // A partially rendered header or a missing account label does not prove logout.
  return main.querySelector(".pagetop a[href^='login'], .pagetop a[href^='/login']") ? false : null;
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
    // The thread in parts that each fit one publish, so the platform never trims a part; the
    // screen watches the first and opens the next ones as the person asks for more.
    const thread = tree ? threadParts(tree, { max: THREAD_MAX, parts: THREAD_PARTS }) : { parts: [[]], total: 0, rest: null };
    const value: ItemValue = {
      head: table ? head.read(table) : null,
      parts: thread.parts.length,
      total: thread.total,
      rest: thread.rest,
      more: moreOf(doc),
    };
    page.feed(FEEDS.item, key).set(value);
    const complete = value.more === null && value.rest === null;
    thread.parts.forEach((part, index) =>
      page.feed(FEEDS.thread, threadPartKey(key, index)).publish(part, { complete: complete && index === thread.parts.length - 1 }));
    return;
  }
  if (path === "/user") {
    const box = doc.querySelector("#bigbox");
    page.feed(FEEDS.profile, key).set(box ? profile.read(box) : null);
    return;
  }
  if (path === "/submit" || path === "/r") {
    const element = doc.querySelector(FORM);
    const owner = mainAccount(doc);
    const result = element ? (owner ? { ...form.read(element), owner } : { unidentified: true }) : null;
    page.feed(FEEDS.form, key).set(result);
    // The original editor can remain mounted across navigation to the rejection
    // page. Never send a different account's field values to that editor.
    if (path === "/r" && element) page.feed(FEEDS.form, "/submit").set({ rejected: true });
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
  // Private lists and parameterized routes never share the public startup feed.
  const front = ["/", "/newest", "/best", "/ask", "/show", "/jobs", "/front"].includes(key);
  const list = main ? records(main.querySelectorAll(stories.items), stories.read) : [];
  // Signed-in lists can omit hidden stories. Only a positive login link
  // identifies a public ordering safe for the next launch.
  if (front) {
    const publicView = session === false && !loginForm(doc);
    page.feed(FEEDS.front, key).publish(list.map(row => ({
      key: row.key, value: { ...row.value as object, publicView },
    })), { complete });
  } else page.feed(FEEDS.stories, key).publish(list, { complete });
  page.feed(FEEDS.comments, key).publish(main ? records(main.querySelectorAll(feedComments.items), feedComments.read) : [], { complete });
  page.feed(FEEDS.paging, key).set(paging);
}
