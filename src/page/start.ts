import { feed, type PageRuntime } from "@nirvanacp/sdk/page";
import { ORIGIN, SEARCH_ORIGIN } from "../model.ts";
import { FEEDS, THREAD_MAX, pageKey } from "../shared/feeds.ts";
import { publishHn } from "./hn.ts";
import { startSearch } from "./search.ts";

/**
 * The feed readers. List pages persist, so Home shows its last stories at once on the next start;
 * the others are read again from the page each time.
 */
export const feedReaders = {
  [FEEDS.stories]: feed({ keyed: true, persist: true }),
  [FEEDS.comments]: feed({ keyed: true, persist: true }),
  [FEEDS.paging]: feed({ shape: "value", keyed: true, persist: true }),
  [FEEDS.item]: feed({ shape: "value", keyed: true }),
  [FEEDS.thread]: feed({ keyed: true, max: THREAD_MAX }),
  [FEEDS.profile]: feed({ shape: "value", keyed: true }),
  [FEEDS.info]: feed({ shape: "value", keyed: true }),
  [FEEDS.form]: feed({ shape: "value", keyed: true }),
  [FEEDS.hits]: feed({ keyed: true }),
  [FEEDS.results]: feed({ shape: "value", keyed: true }),
  [FEEDS.session]: feed({ shape: "value", persist: true }),
};

/**
 * Runs once per document. HN pages are server-rendered, so each is parsed once when it is ready;
 * HN changes a page in place only for votes, collapsed comments and similar, which a debounced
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
  let pending: ReturnType<typeof setTimeout> | undefined;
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
    const main = doc.querySelector("#hnmain");
    if (observer || !main) return;
    // This observer stays for the page's life on purpose: HN changes a page in place for votes,
    // collapsed comments and the like, and the feeds must follow. See decision-0025.
    observer = new MutationObserver(() => {
      clearTimeout(pending);
      pending = setTimeout(() => read(doc), 150);
    });
    observer.observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  });
}
