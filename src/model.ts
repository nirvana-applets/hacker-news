/** Data the adapters publish and the screens render. Website text arrives as plain strings only. */

export const ORIGIN = "https://news.ycombinator.com";

/** A run of text with the formatting HN allows in comments and pages. */
export interface TextPart {
  text: string;
  href?: string;
  strong?: boolean;
  em?: boolean;
  code?: boolean;
}

export interface Story {
  canHide?: boolean;
  canUnhide?: boolean;
  canFlag?: boolean;
  excerpt?: string;
  id: string;
  title: string;
  /** The linked article, or null for Ask HN and other text posts. */
  articleUrl: string | null;
  domain: string | null;
  submitter: string | null;
  score: string | null;
  age: string | null;
  /** "123 comments", "discuss", or null for job posts. */
  comments: string | null;
  rank: string | null;
  /** The page offers an upvote arrow for it. Signed out, the arrow leads to HN's login page. */
  canVote: boolean;
  voted: boolean;
}

export interface CommentEntry {
  id: string;
  author: string | null;
  age: string | null;
  /** Nesting level from HN's indent, 0 for a top-level comment. */
  depth: number;
  /** The id of the comment it answers, from HN's "parent" link, or null at the top level. */
  parent: string | null;
  parts: TextPart[];
  /**
   * Set when `parts` hold only the start of the text: the comment passes the length the applet
   * reads, or a record's byte limit. The screen then offers the comment on the website.
   */
  tooLong?: boolean;
  /** The story a comment belongs to, when the item is itself a comment. */
  onStory: { id: string; title: string } | null;
  /** Thread links such as parent and context, as absolute HN URLs; only on an item that is a comment. */
  links: { label: string; url: string }[];
  /** HN shows a reply link for it. */
  canReply: boolean;
  canVote: boolean;
  voted: boolean;
}

/** The head of a discussion page: its story, or its comment when the item is a comment. */
export interface ItemHead {
  story: Story | null;
  comment: CommentEntry | null;
  text: TextPart[];
  /** HN shows its add-comment form on the page. */
  canComment: boolean;
}

/** HN's "More" link of a paged list or thread. */
export interface MoreLink {
  url: string;
}

/** The comments of a busy thread that stay on HN's page (see `threadOf`): those after the comment `after` names, or all when null. */
export interface RestOfThread {
  count: number;
  after: string | null;
}

export interface UserData {
  name: string;
  created: string | null;
  karma: string | null;
  about: TextPart[];
}

export interface InfoData {
  title: string;
  parts: TextPart[];
}

export interface AccountData {
  name: string;
  karma: string | null;
}

/** HN's submit form: the values its fields hold and the message HN shows after a rejection. */
export interface SubmitForm {
  title: string;
  url: string;
  text: string;
  error: string | null;
}

/** HN's limit for submission titles. */
export const TITLE_LIMIT = 80;

export const validItemId = (id: unknown): id is string =>
  typeof id === "string" && id.length <= 20 && /^[1-9][0-9]*$/.test(id);

export const validUserName = (name: unknown): name is string =>
  typeof name === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(name);

export const itemUrl = (id: string) => `${ORIGIN}/item?id=${id}`;
export const userUrl = (name: string) => `${ORIGIN}/user?id=${encodeURIComponent(name)}`;

/**
 * The address the context opens for a link: a plain `http:` link as `https:`. The website view
 * refuses cleartext pages (ERR_CLEARTEXT_NOT_PERMITTED), and `links.openExternal` takes no `http`
 * link and opens no browser, so the secure address of the same page is the one way to show it.
 */
export function openableUrl(url: string): string {
  return /^http:\/\//i.test(url) ? `https://${url.slice(7)}` : url;
}

/**
 * A link's bare host without `www.`, or null. A list row shows HN's own site text instead (its
 * `.sitestr`), which for some sites adds the first path segment, as in `github.com/user` or
 * `twitter.com/i`; this is the fallback where HN's text is not at hand: search and Saved.
 */
export function hostOf(url: string | null): string | null {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, "") || null; } catch { return null; }
}

/** An http(s) URL without credentials, resolved against `base`, or null. */
export function safeUrl(value: string, base: string = ORIGIN): string | null {
  try {
    const url = new URL(value, base);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password
      && url.href.length <= 2048 ? url.href : null;
  } catch {
    return null;
  }
}

/** The item id of an HN item URL, or null. */
export function itemIdOf(value: string): string | null {
  try {
    const url = new URL(value, ORIGIN);
    const id = url.searchParams.get("id");
    return url.origin === ORIGIN && url.pathname === "/item" && validItemId(id) ? id : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Search, through HN's search site (Algolia), which takes its whole state from the URL.

export const SEARCH_ORIGIN = "https://hn.algolia.com";

export const SEARCH_TYPES = {
  all: "All", story: "Stories", comment: "Comments", ask_hn: "Ask HN", show_hn: "Show HN",
  launch_hn: "Launch HN", job: "Jobs", poll: "Polls",
};
export const SEARCH_DATES = {
  all: "All time", last24h: "Last 24h", pastWeek: "Past week", pastMonth: "Past month",
  pastYear: "Past year", custom: "Custom range",
};
export type SearchType = keyof typeof SEARCH_TYPES;
export type SearchSort = "byPopularity" | "byDate";
export interface SearchQuery {
  query: string;
  type: SearchType;
  sort: SearchSort;
  page: number;
  dateRange: keyof typeof SEARCH_DATES;
  dateStart?: number;
  dateEnd?: number;
  prefix: boolean;
}
export const TOP_SEARCH: SearchQuery = {
  query: "", type: "story", sort: "byPopularity", page: 0, dateRange: "all", prefix: true,
};

export function searchOf(value: string | null | undefined): SearchQuery | null {
  try {
    const url = new URL(value ?? "");
    const params = url.searchParams;
    if (url.origin !== SEARCH_ORIGIN || url.pathname !== "/" || !params.has("query")) return null;
    const page = Number(params.get("page"));
    const type = params.get("type") as SearchType;
    const range = params.get("dateRange") as SearchQuery["dateRange"];
    const start = Number(params.get("dateStart")), end = Number(params.get("dateEnd"));
    const custom = range === "custom" && params.has("dateStart") && Number.isInteger(start) &&
      Number.isInteger(end) && start >= 0 && end > start && end <= 253402300799;
    return {
      query: params.get("query") ?? "",
      type: Object.hasOwn(SEARCH_TYPES, type) ? type : "story",
      sort: params.get("sort") === "byDate" ? "byDate" : "byPopularity",
      page: Number.isSafeInteger(page) && page >= 0 ? page : 0,
      prefix: params.get("prefix") !== "false",
      dateRange: range !== "custom" && Object.hasOwn(SEARCH_DATES, range) ? range : custom ? "custom" : "all",
      ...(custom ? { dateStart: start, dateEnd: end } : {}),
    };
  } catch {
    return null;
  }
}

export function searchUrl(search: SearchQuery): string {
  const { query, type, sort, page, dateRange, dateStart, dateEnd, prefix } = search;
  const params = new URLSearchParams({ dateRange, page: String(page), prefix: String(prefix), query: query.trim().slice(0, 200), sort, type });
  if (dateRange === "custom" && dateStart !== undefined && dateEnd !== undefined) {
    params.set("dateStart", String(dateStart));
    params.set("dateEnd", String(dateEnd));
  }
  params.sort();
  return `${SEARCH_ORIGIN}/?${params}`;
}

/** One search result: a story, or a comment with the story it belongs to. */
export type SearchHit =
  | { kind: "story"; story: Story }
  | { kind: "comment"; comment: CommentEntry };
