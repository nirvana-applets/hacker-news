import { ReaderScreen } from "./screens/reader";
import { ReplyScreen } from "./screens/reply";
import { useEffect, useRef, useState, type ComponentType } from "react";
import { ScreenStack, useStore, useRouter, type CurrentScreen } from "hacklet/sdk/react";
import { ToastProvider, ToastRegion } from "./ui/feedback";
import { Icon, type IconName } from "./ui/icons";
import { CategoriesScreen } from "./screens/categories";
import { FeedScreen, homeFeedOf } from "./screens/feed";
import { InfoScreen } from "./screens/info";
import { ItemScreen } from "./screens/item";
import { MeScreen } from "./screens/me";
import { PostScreen } from "./screens/post";
import { SaveScreen } from "./screens/save";
import { SavedScreen } from "./screens/saved";
import { SettingsScreen } from "./screens/settings";
import { ResultsScreen, SearchControls, RestoreSearch, PreviousResults } from "./screens/search";
import { UserScreen } from "./screens/user";
import { useForgetOnSignOut } from "./screen";
import { useAppliedTheme } from "./settings";
import { CONTEXT } from "./data/index";
import { ORIGIN, searchOf, searchUrl, TOP_SEARCH } from "./model";
import { useData } from "./ui/data";

const SCREENS: Record<string, ComponentType> = {
  search: RestoreSearch, reader: ReaderScreen, reply: ReplyScreen, feed: FeedScreen, item: ItemScreen, user: UserScreen, info: InfoScreen, results: ResultsScreen,
  post: PostScreen, saved: SavedScreen, categories: CategoriesScreen, save: SaveScreen, me: MeScreen, settings: SettingsScreen,
};

/**
 * The tabs. Home is the website context; Search, Saved and Me are applet screens opened as
 * the root of the overlay. A tab's id is its context or screen.
 */
const TABS: { id: string; label: string; icon: IconName; context: boolean }[] = [
  { id: "primary", label: "Home", icon: "home", context: true },
  { id: "search", label: "Search", icon: "search", context: false },
  { id: "saved", label: "Saved", icon: "bookmark", context: false },
  { id: "me", label: "Me", icon: "person", context: false },
];

export function App() {
  const epoch = useStore(useData().epoch);
  return <ToastProvider key={epoch}><Shell /></ToastProvider>;
}

/**
 * The tab roots, where the tab bar shows: Home's feeds (Top, New, Past, Comments, Ask, Show,
 * Jobs), search and its results, Saved and Me. Pushed screens (a discussion, a
 * profile, a list opened from a profile, Categories, Save, Settings) show no tab bar; Back returns.
 */
export function isTabRoot(screen: CurrentScreen | null, url: string | null, depth: number): boolean {
  if (!screen) return false;
  switch (screen.id) {
    case "saved": return depth === 1;
    case "me": return screen.overlay && depth === 1;
    case "results": return screen.context === "primary" && depth === 0;
    // A story's website loads in Home while the feed stays in view until the shell shows the
    // site, so the bar stays with the feed instead of dropping a second before the site appears.
    case "feed": return screen.context === "primary" && depth === 0
      && (homeFeedOf(url) !== null || (url !== null && !url.startsWith(`${ORIGIN}/`)));
    default: return false;
  }
}

/**
 * Opens the screen that sent the person to HN's login page (Post) once HN signed them in and left
 * `/login`; drops it when HN still shows no account.
 */
function useResumeAfterSignIn() {
  const data = useData();
  const { status, navigate } = useRouter();
  const page = status(CONTEXT);
  let path: string | null = null;
  try { path = new URL(page.url).pathname; } catch { /* no page yet */ }
  useEffect(() => {
    const after = data.afterSignIn;
    if (!after.screen || path === null) return;
    if (path === "/login") { after.seen = true; return; }
    if (!after.seen || page.signedIn === undefined || page.status !== "ready") return;
    const screen = after.screen;
    after.screen = null;
    after.seen = false;
    if (page.signedIn) navigate({ screen, mode: "root" });
  }, [data, navigate, path, page.signedIn, page.status]);
}

/**
 * True while the keyboard is up, read from the visual viewport alone: a focused field stays
 * focused after Back closes the keyboard, so focus says nothing. The WebView may shrink as a whole
 * for the keyboard, so the test compares the viewport with the tallest height seen at this width
 * (a rotation starts over) rather than with `innerHeight`.
 */
function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    let width = 0, tallest = 0;
    const update = () => {
      const height = viewport?.height ?? window.innerHeight;
      if (window.innerWidth !== width) { width = window.innerWidth; tallest = 0; }
      tallest = Math.max(tallest, height, window.innerHeight);
      setOpen(height < tallest * 0.85);
    };
    update();
    viewport?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return open;
}

function Shell() {
  const { screen, active, state, select, navigate, status, back } = useRouter();
  useForgetOnSignOut(status(active).signedIn);
  useResumeAfterSignIn();
  useAppliedTheme();
  const searchFrom = useRef<{ index: number; url: string } | null>(null);
  const previous = useRef<React.ContextType<typeof PreviousResults>["current"]>(null);
  useEffect(() => {
    if (screen?.id !== "results") previous.current = null;
  }, [screen?.id]);
  const overlay = state.overlay;
  const depth = overlay.length;
  const root = isTabRoot(screen, state.contexts[active]?.url ?? null, depth);
  // The tab bar stays under the keyboard instead of riding above it.
  const keyboard = useKeyboardOpen();
  const tabs = root && !keyboard;
  // The bar rises once, with the app; coming back with a tab root or a closed keyboard it is simply there.
  const risen = useRef(false);
  useEffect(() => { if (tabs) risen.current = true; }, [tabs]);

  // An overlay opened from a tab (Categories from Saved, say) keeps that tab current. Search
  // results load in the Home context, and the Search tab stays current over them.
  const first = overlay[0]?.id;
  const current = first && TABS.some(tab => !tab.context && tab.id === first) ? first : depth > 0 ? null
    : screen?.id === "results" ? "search" : active;

  const choose = (tab: (typeof TABS)[number]) => {
    // Selecting the current context returns it to its start page, or scrolls to the top there
    // (the router's `select`). An overlay tab scrolls its own screen to the top.
    if (tab.id === "search") {
      const last = searchOf(state.contexts[active]?.url);
      if (last && !depth) {
        document.querySelector<HTMLInputElement>(".algolia input[type=search]")?.focus();
        return;
      }
      const source = state.contexts[active];
      if (!last && source?.url && homeFeedOf(source.url)) searchFrom.current = { index: source.index, url: source.url };
      return navigate({ context: CONTEXT, url: searchUrl(last ?? TOP_SEARCH) });
    }
    if (tab.context) {
      if (screen?.id === "results" && searchFrom.current) {
        if (screen.index === searchFrom.current.index + 1) return back();
        return navigate({ url: searchFrom.current.url, mode: "replace" });
      }
      return select(tab.id);
    }
    if (tab.id === current && first === tab.id && depth === 1) {
      // The front screen is the one the stack leaves interactive.
      document.querySelector(".nv-stack > .stage:not([inert]) .screen")?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    navigate({ screen: tab.id, mode: "root" });
  };

  // The stack keeps the screens under the front one mounted and animates the real screens, so a
  // tap draws its destination at once and Back reveals the screen as it was.
  return <div className={`app${root ? " tab-root" : ""}${tabs ? " has-tabs" : ""}`}>
    {screen?.id === "results" && <SearchControls current={searchOf(status(active).url) ?? TOP_SEARCH} />}
    <main className="content">
      <PreviousResults.Provider value={previous}>
        <ScreenStack screens={SCREENS} screenClassName="stage" />
      </PreviousResults.Provider>
    </main>
    {tabs && <nav className={`tabs${risen.current ? "" : " rise"}`} aria-label="Sections">
      {TABS.map(tab => {
        const here = tab.id === current;
        return <button type="button" key={tab.id} className="tab" aria-current={here ? "page" : undefined} onClick={() => choose(tab)}>
          <span className="tab-icon"><Icon name={tab.icon} /></span>
          <span className="tab-label">{tab.label}</span>
        </button>;
      })}
    </nav>}
    <ToastRegion />
  </div>;
}
