import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCommand, usePending, useRouter, useStore, VirtualList } from "hacklet/sdk/react";
import { ORIGIN, type CommentEntry, type Story } from "../model";
import { Icon } from "../ui/icons";
import { StorySheet } from "../components/storyActions";
import { isProfileFeed, ProfileBanner, ProfileShare } from "./user";
import { FEEDS, type PagingValue } from "../shared/feeds";
import { useData, useFeed } from "../ui/data";
import { CommentRow, invoking, StoryRow } from "../components/story";
import { EmptyNotice, InlineError } from "../components/states";
import { useBusy } from "../ui/feedback";
import { PageScroller, RefreshButton, ScreenHead, useOpenUrl } from "../ui/frame";
import { CommentListSkeleton, StoryListSkeleton } from "../ui/skeletons";
import { LoadError, useSawLoading } from "../ui/states";
import { whenScreen } from "../routes";
import { dataOf, onScreen, useRefresh, useSignedIn, usePageStatus, useScreenKey, viewOf } from "../screen";

/** The Home feed chooser. Each choice is an HN URL, so the route table still decides the screen. */
const HOME_FEEDS = [
  { label: "Top", title: "Top stories", paths: ["/", "/news"] },
  { label: "New", title: "New stories", paths: ["/newest"] },
  { label: "Best", title: "Best stories", paths: ["/best"] },
  { label: "Ask", title: "Ask HN", paths: ["/ask"] },
  { label: "Show", title: "Show HN", paths: ["/show"] },
  { label: "Jobs", title: "Jobs", paths: ["/jobs"] },
  { label: "Past", title: "Past stories", paths: ["/front"] },
  { label: "Comments", title: "Comments", paths: ["/newcomments"] },
];

type HomeFeed = typeof HOME_FEEDS[number];

/** Room kept beside a chip scrolled into view, wider than the fade at the row's end. */
const CHIP_ROOM = 32;

/**
 * The Home feed chips. The fade shows only while more chips lie to the right. The row starts at
 * its start when the first chip is chosen, and a chosen chip that is cut off scrolls fully into
 * view with room beside it; a chip already in view leaves the row where it is. Nothing scrolls
 * before the row has a width, as while the screen mounts off stage.
 */
function FeedChips({ chosen, choose }: { chosen: HomeFeed; choose: (feed: HomeFeed) => void }) {
  const row = useRef<HTMLElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const nav = row.current;
    if (!nav) return;
    const measure = () => setMore(nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
    const reveal = () => {
      const width = nav.clientWidth;
      const picked = nav.querySelector<HTMLElement>("[aria-pressed=true]");
      if (!picked || width === 0) return false;
      if (chosen === HOME_FEEDS[0]) { nav.scrollLeft = 0; return true; }
      // The row is the chips' offset parent, so offsets are in its scrolled content and ignore transforms.
      const left = picked.offsetLeft, right = left + picked.offsetWidth;
      const start = nav.scrollLeft;
      if (left - CHIP_ROOM < start) nav.scrollLeft = Math.max(0, left - CHIP_ROOM);
      else if (right + CHIP_ROOM > start + width) nav.scrollLeft = right + CHIP_ROOM - width;
      return true;
    };
    // The first frame may come before layout; one more try once the row has a width.
    let frame = 0;
    if (!reveal()) frame = requestAnimationFrame(() => { reveal(); measure(); });
    measure();
    nav.addEventListener("scroll", measure, { passive: true });
    const resize = () => { reveal(); measure(); };
    window.addEventListener("resize", resize);
    return () => { cancelAnimationFrame(frame); nav.removeEventListener("scroll", measure); window.removeEventListener("resize", resize); };
  }, [chosen]);
  return <nav ref={row} className={more ? "chips head-chips has-more" : "chips head-chips"} aria-label="Feeds">{HOME_FEEDS.map(feed =>
    <button type="button" key={feed.label} className="chip" aria-pressed={feed === chosen}
      onClick={() => feed !== chosen && choose(feed)}>{feed.label}</button>)}</nav>;
}

/** The Home feed a URL shows, or null for any other list. */
export function homeFeedOf(url: string | null) {
  const path = url ? new URL(url).pathname : "/";
  return HOME_FEEDS.find(feed => feed.paths.includes(path)) ?? null;
}

/** Titles of the lists outside the chooser, by path. */
const TITLES: Record<string, string> = {
  "/shownew": "New Show", "/asknew": "New Ask", "/best": "Best", "/active": "Active", "/from": "From site",
  "/submitted": "Submissions", "/threads": "Comments", "/favorites": "Favorites", "/hidden": "Hidden", "/upvoted": "Upvoted",
};

/** Lists whose rows are comments rather than stories, so their skeleton is a comment list. */
const COMMENT_LISTS = new Set(["/newcomments", "/threads"]);

/**
 * A list page: stories, or comments on `/newcomments` and `/threads`. Rows are `memo` components
 * keyed by the record key, so a patch that changes one row renders only that row.
 */
export function FeedScreen() {
  const page = usePageStatus();
  const { navigate } = useRouter();
  // The list stays in memory for same-account returns.
  const key = useScreenKey("feed");
  const stories = useFeed<Story>(FEEDS.stories, key);
  const comments = useFeed<CommentEntry>(FEEDS.comments, key);
  const more = useFeed<never, PagingValue>(FEEDS.paging, key).value?.more ?? null;
  const loadMore = useCommand("loadMore");
  const pendingMore = usePending().some(input => invoking(input, "loadMore"));
  const [busyMore, runMore] = useBusy();
  const open = useOpenUrl();
  const signedIn = useSignedIn(page);
  const list = onScreen(page, "feed");
  const path = page.url ? new URL(page.url).pathname : "/";
  const chosen = homeFeedOf(page.url);
  const profile = isProfileFeed(page.url);
  const session = useStore(useData().session).value;
  const ownThreads = path === "/threads" && session && new URL(page.url).searchParams.get("id") === session.name ? session.name : null;
  const [options, setOptions] = useState(false);
  const storyRows = list ? stories.items : [];
  const commentRows = list && storyRows.length === 0 ? comments.items : [];
  // A single Comments page can contain dozens of long rich-text bodies.
  // Keep the header and paging button outside the measured window.
  const byId = useMemo(() => new Map(comments.items.map((entry, i) => [comments.keys[i]!, entry])), [comments.items, comments.keys]);
  const commentKeys = comments.window?.keys ?? comments.keys;
  const renderComment = useCallback((id: string) => {
    const entry = byId.get(id);
    return entry ? <CommentRow head entry={entry} storyId={entry.onStory?.id ?? entry.id}
      direct={!!ownThreads && entry.author !== ownThreads && !!entry.parent && byId.get(entry.parent)?.author === ownThreads}
      signedIn={signedIn} onLink={open} /> : <div aria-hidden="true" style={{ height: 250 }} />;
  }, [byId, signedIn, open, ownThreads]);
  const { busy, failed: refreshFailed, retry } = useRefresh(page);
  const partial = list && (stories.status === "error" || comments.status === "error");
  // Empty only once both lists have read this page: a comments page has no stories, and its
  // comments watch can deliver after the stories watch.
  const view = viewOf(page, [dataOf(list, stories), dataOf(list, comments)]);
  const fadeIn = useSawLoading(view === "loading");
  const loadingMore = busyMore || pendingMore;

  const next = () => void runMore(() => loadMore(undefined, { expect: { url: whenScreen("feed") } }).then(result => {
    // The click did not leave the page; the link's URL still opens the next page.
    if (result.outcome === "failed" && more) open(more.url);
  }));

  const head = chosen
    ? <div className="home-header">
        <ScreenHead actions={<>
          <button type="button" className="icon-button" aria-label="Post" onClick={() => navigate({ screen: "post" })}>
            <Icon name="plus" />
          </button>
          <button type="button" className="icon-button" aria-label="Feed options" aria-haspopup="dialog" onClick={() => setOptions(true)}>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 7h9m5 0h4M3 17h4m5 0h9" /><circle cx="14.5" cy="7" r="2.5"/><circle cx="9.5" cy="17" r="2.5"/>
            </svg>
          </button>
        </>}>
          <h1><span className="hn-logo" aria-hidden="true">Y</span>{chosen.title}</h1>
        </ScreenHead>
        <FeedChips chosen={chosen} choose={feed => navigate({ url: ORIGIN + feed.paths[0], mode: "replace" })} />
        {options && <StorySheet label="Feed options" close={() => setOptions(false)}>
          <button type="button" disabled={busy} onClick={() => { setOptions(false); retry(); }}><Icon name="refresh" />Refresh</button>
          <button type="button" onClick={() => { setOptions(false); navigate({ screen: "settings" }); }}>
            <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 19 10 4h2l7 15M6 13h10M18 5h4M20 3v4" /></svg>
            Settings
          </button>
        </StorySheet>}
      </div>
    : <ScreenHead title={profile ? "Profile" : TITLES[path] ?? "Hacker News"} actions={<>
        <RefreshButton busy={busy} onRefresh={retry} />
        {profile && <ProfileShare url={page.url} />}
      </>} />;

  const skeleton = COMMENT_LISTS.has(path) ? <CommentListSkeleton /> : <StoryListSkeleton rank={chosen !== null} />;
  return <>
    {head}
    {view === "error" ? <LoadError error={page.error ?? stories.error ?? comments.error} site="Hacker News" />
      : view === "loading" ? (profile ? <div className="screen"><ProfileBanner url={page.url} />{skeleton}</div> : skeleton)
      : <PageScroller busy={busy} className="feed-screen">
        {profile && <ProfileBanner url={page.url} />}
        {ownThreads && <h2 className="discussion-label">From your replies</h2>}
        {refreshFailed && <InlineError onRetry={retry}>Couldn't refresh. Showing the last copy.</InlineError>}
        {partial && view === "content" && <InlineError>Some rows couldn't be read.</InlineError>}
        {view === "empty" && <EmptyNotice title="Nothing here yet"><p>This list is empty on Hacker News.</p></EmptyNotice>}
        {view === "content" && <div className={fadeIn ? "reveal" : undefined}>
          {storyRows.map(story => <StoryRow key={story.id} story={story} signedIn={signedIn} rank={chosen !== null} />)}
          {commentRows.length > 0 && <VirtualList id={`comments:${key}`} keys={commentKeys} onRange={comments.window?.range}
            estimateHeight={250} renderItem={renderComment} />}
          {more && <div className="more">
            <button type="button" className="button secondary" disabled={loadingMore || page.stale} aria-busy={loadingMore} onClick={next}>
              {loadingMore ? <><span className="spinner" aria-hidden="true" /> Loading more</> : "More"}
            </button>
          </div>}
        </div>}
      </PageScroller>}
  </>;
}
