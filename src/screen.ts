import { useCallback, useEffect, useRef, useState } from "react";
import { useGenesis, useRouter, useScreen, useStore, type DataStatus, type RouteStatus } from "@nirvanacp/sdk/react";
import { useData } from "./ui/data.ts";
import type { FeedSnapshot } from "./data/index.ts";
import { ROUTES } from "./routes";
import { pageKey } from "./shared/feeds.ts";

const SCREEN_OF = new Map(ROUTES.map(route => [route.id, route.screen ?? route.id]));

/** True when the status's route renders `screen`, so the page's data belongs to that screen. */
export const onScreen = (status: RouteStatus, screen: string) =>
  status.routeId !== null && SCREEN_OF.get(status.routeId) === screen;

/**
 * Whether HN shows an account: the page's own answer, and while the page has none (a refresh, a
 * kept copy, the search site) the account the session feed showed last. Rows read during a
 * refresh then draw the same vote column as the rows that replace them. Unknown counts as signed out.
 */
export function useSignedIn(status: RouteStatus): boolean {
  const session = useStore(useData().session).value;
  if (typeof status.signedIn === "boolean") return status.signedIn;
  return session !== null && session !== false;
}

/**
 * The route status of a context, the active one by default, as the screen calling it sees it. The
 * `ScreenStack` keeps covered screens mounted, and the router's status follows the page in front:
 * a screen follows it only while it is the router's screen and, for a routed screen reading its
 * own context, while the page is one of its routes (a Back's page that is still loading counts).
 * Otherwise it keeps the status it saw last, so a feed under a discussion keeps its rows instead
 * of turning into a skeleton as it is covered, and shows them at once on Back.
 */
export function usePageStatus(context?: string): RouteStatus {
  const router = useRouter();
  const own = useScreen();
  const live = router.status(context);
  const kept = useRef<RouteStatus | null>(null);
  const front = !own || router.screen?.key === own.key;
  const mine = !own || own.overlay || context !== undefined || onScreen(live, own.id);
  if (kept.current === null || (front && mine)) kept.current = live;
  return kept.current;
}

/** The page key of a context's page, for its keyed feeds: null while the page is not this screen's. */
export function useScreenKey(screen: string, context?: string): string | null {
  const page = usePageStatus(context);
  return onScreen(page, screen) ? pageKey(page.url) : null;
}

/**
 * The data state of a feed, in the terms of `viewOf`: `loading` while the page belongs to another
 * screen or nothing came yet, `empty` once the page published nothing, `stale` for a kept copy.
 */
export function dataOf(here: boolean, feed: FeedSnapshot<unknown, unknown>): DataStatus {
  if (!here) return "loading";
  const has = feed.items.length > 0 || feed.value !== null;
  switch (feed.status) {
    case "ready": return has ? "fresh" : "empty";
    case "stale": return "stale";
    case "error": return "failed";
    default: return "loading";
  }
}

/** True once a feed holds what the current page published, so "not found" and "empty" may show. */
export const delivered = (feed: FeedSnapshot<unknown, unknown>) => feed.status === "ready";

/** What a routed screen draws, in the native-feel order of precedence. */
export type View = "error" | "empty" | "loading" | "content";

/**
 * Picks the state to draw from the data states of the screen's watches (`watchStatus`), or
 * `loading` for a watch whose data belongs to another screen. Content, fresh or kept from an
 * earlier visit (`stale`), always wins, so a refresh or a cold start with kept data never shows a
 * skeleton. Empty only once every watch read this page and the page is ready. Signed out, the
 * router shows HN's sign-in page instead.
 */
export function viewOf(page: RouteStatus, data: readonly DataStatus[]): View {
  if (data.some(status => status === "fresh" || status === "stale")) return "content";
  if (page.status === "error" || data.includes("failed")) return "error";
  if (page.status === "ready" && !page.stale && data.every(status => status === "empty")) return "empty";
  return "loading";
}

/** How long a reload may turn the Refresh icon before the screen calls it failed and offers Retry. */
export const REFRESH_LIMIT_MS = 10_000;

/**
 * The refresh state of a routed screen. `busy` (the turning icon and the progress bar) holds only
 * while the page loads, and at most `REFRESH_LIMIT_MS` per reload: a failed reload reports `error`
 * with `stale` set, which is not loading, and a reload that never settles stops turning at the
 * limit. `failed` then shows "Couldn't refresh" over the kept copy, and `retry` reloads and starts
 * the limit again. A load that settles later still replaces the copy and clears `failed`.
 */
export function useRefresh(page: RouteStatus): { busy: boolean; failed: boolean; retry: () => void } {
  const { reload } = useRouter();
  const loading = page.status === "loading";
  const [late, setLate] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    setLate(false);
    if (!loading) return;
    const timer = window.setTimeout(() => setLate(true), REFRESH_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, [loading, round, page.url]);
  const retry = useCallback(() => { setRound(value => value + 1); reload(); }, [reload]);
  return { busy: loading && !late, failed: page.status === "error" || (loading && late), retry };
}

const SIGNED_OUT_KEY = "hn-bookmarks.signedOut";

/**
 * Forgets the pages Genesis kept, in memory and on the phone, when HN shows no account and the
 * applet last saw one (or never saw either), so a signed-out start never shows the last account's
 * feed or votes. Only the sign-in state is remembered here, never website data.
 */
export function useForgetOnSignOut(signedIn: boolean | undefined) {
  const genesis = useGenesis();
  useEffect(() => {
    if (signedIn === undefined) return;
    const now = signedIn ? "no" : "yes";
    let last: string | null = null;
    try { last = localStorage.getItem(SIGNED_OUT_KEY); } catch { /* storage unavailable */ }
    if (last === now) return;
    try { localStorage.setItem(SIGNED_OUT_KEY, now); } catch { /* storage unavailable */ }
    if (!signedIn) genesis.forgetCached().catch(error => console.error("Genesis could not forget kept pages", error));
  }, [genesis, signedIn]);
}
