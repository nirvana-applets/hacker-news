import type { UrlGuard } from "@nirvanacp/moksha/page";
import type { Route } from "@nirvanacp/moksha/contracts";

type RouterRoute = Route & {
  ready: { reader: string };
  requiresAccount?: boolean;
};

const HN = { reader: "ready.hn" };
/** An item or profile: HN's layout, or HN's bare "No such item." or "No such user." answer. */
const ENTITY = { reader: "ready.item" };
const FEED = { screen: "feed", ready: HN };
const INFO = { screen: "info", ready: { reader: "ready.info" } };

/**
 * The router's route table, in match order: the first route whose pattern and query keys match a
 * URL renders its screen. A URL without a route shows the website in the same session.
 */
export const ROUTES: RouterRoute[] = [
  // An old Me link (`/news?account=1`) still opens Me; the Me tab itself is an applet screen.
  { id: "account", pattern: "/news", query: ["account"], screen: "me", context: "primary", ready: HN, requiresAccount: true },
  { id: "search", pattern: "/", query: ["query"], screen: "results", context: "primary", ready: { reader: "ready.search" } },
  { id: "home", pattern: "/", context: "primary", ...FEED },
  { id: "news", pattern: "/news", context: "primary", ...FEED },
  ...["newest", "front", "newcomments", "ask", "show", "shownew", "asknew", "jobs", "best", "active", "from"]
    .map(id => ({ id, pattern: `/${id}`, ...FEED })),
  ...["submitted", "threads", "favorites"].map(id => ({ id, pattern: `/${id}`, query: ["id"], ...FEED })),
  // HN shows a signed-out person its login form for these lists.
  ...["hidden", "upvoted"].map(id => ({ id, pattern: `/${id}`, query: ["id"], ...FEED, requiresAccount: true })),
  { id: "item", pattern: "/item", query: ["id"], screen: "item", ready: ENTITY },
  { id: "user", pattern: "/user", query: ["id"], screen: "user", ready: ENTITY },
  { id: "formatdoc", pattern: "/formatdoc", ...INFO },
  { id: "faq", pattern: "/newsfaq.html", ...INFO },
  { id: "guidelines", pattern: "/newsguidelines.html", ...INFO },
  { id: "lists", pattern: "/lists", ...INFO },
  { id: "leaders", pattern: "/leaders", ...INFO },
  { id: "submit", pattern: "/submit", screen: "post", context: "primary", ready: { reader: "ready.submit" }, requiresAccount: true },
  { id: "submit-result", pattern: "/r", screen: "post", ready: { reader: "ready.submit" }, requiresAccount: true },
];

/** Screens with no website page. Settings loads nothing. Post and Me hold their state in the applet and use HN's pages only to act. */
export const OVERLAY_SCREENS = ["reader", "reply", "search", "saved", "categories", "save", "post", "me", "settings"];

/** HN's login page for a URL that needs the account; it returns to the URL afterwards. */
export function signInUrl(url: string) {
  const { pathname, search } = new URL(url);
  return `/login?goto=${encodeURIComponent(pathname.slice(1) + search)}`;
}

const guards = new Map<string, UrlGuard[]>();

/**
 * The URLs a screen's routes match, as watch guards: a screen's watches read only on its own
 * pages. One array per screen, so a watch keeps the same options across renders.
 */
export function whenScreen(screen: string): UrlGuard[] {
  let found = guards.get(screen);
  if (!found) {
    found = ROUTES.filter(route => (route.screen ?? route.id) === screen)
      .map(route => (route.query ? { pattern: route.pattern, query: route.query } : { pattern: route.pattern }));
    guards.set(screen, found);
  }
  return found;
}
