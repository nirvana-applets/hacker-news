/**
 * The page feeds: what the page module publishes from `start` and the data layer watches. Shared
 * by both sides, so it imports no renderer and no page code.
 */
import { ORIGIN, SEARCH_ORIGIN, searchOf, type AccountData, type CommentEntry, type InfoData, type ItemHead, type MoreLink, type RestOfThread, type SearchQuery, type SearchHit, type Story, type SubmitForm, type UserData } from "../model.ts";

/** Feed names. They differ from the DOM readers the adapter tests still read. */
export const FEEDS = {
  /** Keyed by page: the stories of a list page, in page order. */
  stories: "list_stories",
  front: "front_stories",
  /** Keyed by page: the comments of a comment list page (`/newcomments`, `/threads`). */
  comments: "list_comments",
  /** Keyed by page: the list page's "More" link. */
  paging: "list_paging",
  /** Keyed by page: an item's head, how the thread is split into parts, the rest of a busy thread and the thread's "More" link. */
  item: "item_head",
  /** Keyed by thread part (`threadPartKey`): one part of an item's comments, in page order. */
  thread: "item_thread",
  /** Keyed by page: a user's profile. */
  profile: "user_profile",
  /** Keyed by page: an information page. */
  info: "info_page",
  /** Keyed by page: HN's submit form, or null on a page that shows the login form instead. */
  form: "submit_form",
  /** Keyed by search: the hits of one result page of HN's search site. */
  hits: "search_hits",
  /** Keyed by search: the result count and the next result page. */
  results: "search_meta",
  /** The account the top bar of the current HN page shows, or false while signed out. */
  session: "session",
} as const;

/** The most comments of one thread part (one key of the thread feed). */
export const THREAD_MAX = 200;
/**
 * The most parts of one thread: 2,400 comments, more than HN puts on one page of nearly every
 * thread, and far below the 50 keys a keyed feed keeps per document.
 */
export const THREAD_PARTS = 12;

/** The key the part `index` of the thread on the page `key` is published under; `#` never appears in a page key. */
export const threadPartKey = (key: string, index: number) => (index === 0 ? key : `${key}#${index}`);

export interface PagingValue { more: MoreLink | null }
/**
 * An item page: its head, the number of thread parts published (`threadPartKey`) and the comments
 * they hold, the comments past the last part that stay on HN's page, and HN's "More" link.
 */
export interface ItemValue { head: ItemHead | null; parts: number; total: number; rest: RestOfThread | null; more: MoreLink | null }
export interface SearchMeta { pages?: number; timing?: string; total: string | null; more: MoreLink | null }
export type SessionValue = AccountData | false;
export type { CommentEntry, InfoData, SearchHit, Story, SubmitForm, UserData };

/**
 * The key a page publishes its keyed feeds under and the UI watches them by: the path and query
 * of an HN page, or the search of a results URL on the search site. Null for any other URL.
 */
export function pageKey(value: string | null | undefined): string | null {
  let url: URL;
  try { url = new URL(value ?? ""); } catch { return null; }
  if (url.origin === ORIGIN) return (url.pathname + url.search).slice(0, 512);
  if (url.origin !== SEARCH_ORIGIN) return null;
  const search = searchOf(url.href);
  return search ? searchKey(search) : null;
}

/** The key of one result page on the search site. */
export function searchKey(s: SearchQuery) {
  const range = s.dateRange === "custom" ? `${s.dateStart}-${s.dateEnd}` : s.dateRange;
  return `search:${s.type}:${s.sort}:${range}:${Number(s.prefix)}:${s.page}:${s.query.trim().slice(0, 200)}`;
}

/** A watch id for a keyed feed: watch ids allow few characters, so the key is hashed (FNV-1a). */
export function watchId(name: string, key: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${name}:${hash.toString(36)}:${key.length}`;
}
