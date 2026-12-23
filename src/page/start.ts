import { readBatch, feed, type PageRuntime } from "@nirvanacp/moksha/page";
import { ORIGIN, SEARCH_ORIGIN } from "../model.ts";
import { FEEDS, THREAD_MAX, pageKey } from "../shared/feeds.ts";
import { publishHn } from "./hn.ts";
import { startSearch } from "./search.ts";

/**
 * Read fresh rows for each account, including on cold start.
 */
export const feedReaders = {
  [FEEDS.front]: feed({ keyed: true }),
  [FEEDS.stories]: feed({ keyed: true }),
  [FEEDS.comments]: feed({ keyed: true }),
  [FEEDS.paging]: feed({ shape: "value", keyed: true }),
  [FEEDS.item]: feed({ shape: "value", keyed: true }),
  [FEEDS.thread]: feed({ keyed: true, max: THREAD_MAX }),
  [FEEDS.profile]: feed({ shape: "value", keyed: true }),
  [FEEDS.info]: feed({ shape: "value", keyed: true }),
  [FEEDS.form]: feed({ shape: "value", keyed: true }),
  [FEEDS.hits]: feed({ keyed: true }),
  [FEEDS.results]: feed({ shape: "value", keyed: true }),
  [FEEDS.session]: feed({ shape: "value" }),
};

/**
 * Runs once per document. HN pages are server-rendered, so each is parsed once when it is ready;
 * HN changes a page in place only for votes, collapsed comments and similar, which a batched
 * observer of its layout table reads again. The search site is handled in `startSearch`. While
 * the website is hidden, its images and fonts are not loaded.
 */
export function start(page: PageRuntime) {
  page.net.block({ types: ["image", "font"] });
  const origin = page.location.origin;
  // The search site shows no HN top bar, so it publishes no session: the session feed keeps the
  // account the last HN page showed.
  if (origin === SEARCH_ORIGIN) {
    startSearch(page);
    return;
  }
  if (origin !== ORIGIN) return;

  let observer: MutationObserver | null = null;

  const read = (doc: Document) => {
    const key = pageKey(doc.location.href);
    if (!key) return;
    try {
      publishHn(page, doc, key);
    } catch (error) {
      console.warn("Hacker News: the page did not read", error);
    }
  };

  page.onDocument(doc => {
    read(doc);
    if (observer) return;
    const batch = readBatch(() => read(doc));
    if (doc.location.pathname === "/submit") {
      const onInput = () => batch.schedule();
      doc.addEventListener("input", onInput, true);
      doc.defaultView?.addEventListener("pagehide", () => doc.removeEventListener("input", onInput, true), { once: true });
    }
    let root: Element | null = null;
    observer = new MutationObserver(() => {
      if (!root?.isConnected || root.id !== "hnmain") connect();
      batch.schedule();
    });
    function connect() {
      observer!.disconnect();
      root = doc.querySelector("#hnmain");
      // Watch direct children of ancestors so replacement of the table or body
      // reattaches the subtree observer, even if the page was initially empty.
      for (let node = root?.parentNode; node; node = node.parentNode) {
        observer!.observe(node, { childList: true });
      }
      observer!.observe(root ?? doc, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ["id", "class", "hidden", "href", "aria-pressed"],
      });
    }
    connect();
  });
}
