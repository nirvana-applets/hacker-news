/**
 * The page feeds: what the page module publishes from `start` and the data layer watches. Shared
 * by both sides, so it imports no renderer and no page code.
 */
import { ORIGIN, SEARCH_ORIGIN, searchOf, type AccountData, type CommentEntry, type InfoData, type ItemHead, type MoreLink, type RestOfThread, type SearchHit, type Story, type SubmitForm, type UserData } from "../model.ts";

/** Feed names. They differ from the DOM readers the adapter tests still read. */
export const FEEDS = {
  /** Keyed by page: the stories of a list page, in page order. */
  stories: "list.stories",
  /** Keyed by page: the comments of a comment list page (`/newcomments`, `/threads`). */
  comments: "list.comments",
  /** Keyed by page: the list page's "More" link. */
  paging: "list.paging",
  /** Keyed by page: an item's head, the rest of a busy thread and the thread's "More" link. */
  item: "item.head",
  /** Keyed by page: an item's comments, in page order. */
  thread: "item.thread",
  /** Keyed by page: a user's profile. */
  profile: "user.profile",
  /** Keyed by page: an information page. */
  info: "info.page",
  /** Keyed by page: HN's submit form, or null on a page that shows the login form instead. */
  form: "submit.form",
  /** Keyed by search: the hits of one result page of HN's search site. */
  hits: "search.hits",
  /** Keyed by search: the result count and the next result page. */
  results: "search.meta",
  /** The account the top bar of the current HN page shows, or false while signed out. */
  session: "session",
} as const;

/** The most comments of a thread the applet reads; the rest stay on HN's page. */
export const THREAD_MAX = 200;

export interface PagingValue { more: MoreLink | null }
export interface ItemValue { head: ItemHead | null; rest: RestOfThread | null; more: MoreLink | null }
export interface SearchMeta { total: string | null; more: MoreLink | null }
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
  return search ? searchKey(search.query, search.type, search.sort, search.page) : null;
}

/** The key of one result page on the search site. */
export const searchKey = (query: string, type: string, sort: string, page: number) =>
  `search:${type}:${sort}:${page}:${query.trim().slice(0, 200)}`;

/** A watch id for a keyed feed: watch ids allow few characters, so the key is hashed (FNV-1a). */
export function watchId(name: string, key: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${name}:${hash.toString(36)}:${key.length}`;
}
