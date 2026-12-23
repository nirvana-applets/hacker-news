import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useScreen, VirtualList } from "hacklet/sdk/react";
import { domainOf, libraryMessage, listSaved, removeStory, useLibrary, type Folder, type FolderFilter, type SavedEntry, type UnreadableBookmark } from "../library";
import { StoryTitle, useRowOpen } from "../components/story";
import { InlineError } from "../components/states";
import { Link, Meta } from "../components/ui";
import { RetryButton, useBusy, useShownLoading, useToast } from "../ui/feedback";
import { PageScroller, RefreshButton, ScreenHead } from "../ui/frame";
import { Icon } from "../ui/icons";
import { SavedSkeleton } from "../ui/skeletons";
import { Notice, useSawLoading } from "../ui/states";

/** Past this many stories, Saved draws only the rows near the screen. */
const LONG_LIST = 50;
const PAGE = 30;
/** The most rows the store returns in one page. */
const PAGE_MAX = 100;

interface ListState { key: string; bookmarks: SavedEntry[]; next: string | null; loading: boolean; error: unknown }

/** Adds a page's rows that are not in the list yet. */
const appendNew = (list: SavedEntry[], page: SavedEntry[]) => {
  const seen = new Set(list.map(bookmark => bookmark.itemId));
  return [...list, ...page.filter(bookmark => !seen.has(bookmark.itemId))];
};

/**
 * Saved stories in one view, read page by page from the store. A change to the library reads as
 * many rows as are shown again in place; a change of folder or search starts from the first page.
 */
function useSavedList(folder: FolderFilter, q: string, version: number, enabled: boolean) {
  const key = `${folder}\n${q}`;
  const [list, setList] = useState<ListState>({ key, bookmarks: [], next: null, loading: true, error: null });
  const serial = useRef(0);
  const shown = useRef(0);
  shown.current = list.key === key ? list.bookmarks.length : 0;

  const read = useCallback((wanted: number) => {
    const current = ++serial.current;
    setList(previous => previous.key === key ? { ...previous, loading: true, error: null } : { key, bookmarks: [], next: null, loading: true, error: null });
    (async () => {
      let bookmarks: SavedEntry[] = [];
      let next: string | null = null;
      do {
        const page = await listSaved({ folder, q, after: next, limit: Math.min(PAGE_MAX, Math.max(PAGE, wanted - bookmarks.length)) });
        bookmarks = appendNew(bookmarks, page.bookmarks);
        next = page.next;
      } while (next && bookmarks.length < wanted && current === serial.current);
      return { bookmarks, next };
    })().then(
      page => { if (current === serial.current) setList({ key, bookmarks: page.bookmarks, next: page.next, loading: false, error: null }); },
      error => { if (current === serial.current) setList(previous => ({ ...previous, key, loading: false, error })); },
    );
  }, [folder, q, key]);

  useEffect(() => {
    if (enabled) read(Math.max(PAGE, shown.current));
  }, [read, version, enabled]);

  const more = useCallback(() => {
    if (list.loading || !list.next || list.key !== key) return;
    const current = ++serial.current;
    const after = list.next;
    setList(previous => ({ ...previous, loading: true }));
    listSaved({ folder, q, after, limit: PAGE }).then(
      page => {
        if (current !== serial.current) return;
        setList(previous => ({ key, bookmarks: appendNew(previous.bookmarks, page.bookmarks), next: page.next, loading: false, error: null }));
      },
      error => { if (current === serial.current) setList(previous => ({ ...previous, loading: false, error })); },
    );
  }, [list, folder, q, key]);

  const current = list.key === key ? list : { key, bookmarks: [], next: null, loading: true, error: null };
  return { ...current, more, reload: () => read(Math.max(PAGE, shown.current)) };
}

/** The search text 200 ms after the last keystroke. */
function useSettled(value: string, delay = 200) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/** The Saved tab: saved stories by folder, searched in the store. */
export function SavedScreen() {
  const { navigate } = useRouter();
  // The screen's own params, also while another screen covers it.
  const screen = useScreen();
  const library = useLibrary();
  const [query, setQuery] = useState("");
  const q = useSettled(query.trim());
  const [refreshing, runRefresh] = useBusy();
  const ready = library.status === "ready";
  const wanted = screen?.params.filter;
  const filter: FolderFilter = wanted === "unfiled" || library.folders.some(folder => folder.id === wanted) ? wanted! : "all";
  const setFilter = (value: string) => navigate({ screen: "saved", params: { filter: value }, mode: "replace" });
  const list = useSavedList(filter, q, library.version, ready);
  const firstLoad = !ready || (list.loading && list.bookmarks.length === 0 && !list.error);
  const fadeIn = useSawLoading(firstLoad && library.status !== "error");
  const busy = refreshing;
  const refresh = () => void runRefresh(async () => { await library.retry(); list.reload(); });

  const head = <ScreenHead title="Saved" actions={<>
    <button type="button" className="icon-button" aria-label="Manage folders" onClick={() => navigate({ screen: "categories" })}>
      <Icon name="folder" />
    </button>
    <RefreshButton busy={busy} onRefresh={refresh} />
  </>} />;

  // An error with nothing to show is not "Nothing saved yet".
  if (!ready && library.status === "error") return <>
    {head}
    <div className="screen">
      <Notice title="Couldn't load saved stories" role="alert">
        <p>{libraryMessage(library.error)}</p>
        <div className="row-buttons"><RetryButton error={library.error} onRetry={() => void library.retry()} /></div>
      </Notice>
    </div>
  </>;
  if (!ready) return <>{head}<SavedSkeleton /></>;

  const nothingSaved = library.counts.all === 0;
  const folderName = library.folders.find(folder => folder.id === filter)?.name;
  const empty = q
    ? { title: "No results", text: `Nothing saved matches “${q}”${filter === "all" ? "" : " here"}.` }
    : nothingSaved
      ? { title: "Nothing saved yet", text: "Swipe left on a story or hold it and choose Save to folder." }
      : filter === "unfiled"
        ? { title: "No unfiled stories", text: "Every saved story is in a folder." }
        : { title: "No stories in this folder", text: `Nothing is saved in ${folderName ?? "this folder"} yet.` };

  return <>
    {head}
    <PageScroller busy={busy}>
      <div className={fadeIn ? "reveal" : undefined}>
        {library.error != null && <InlineError>{libraryMessage(library.error)}</InlineError>}
        {!nothingSaved && <>
          <nav className="chips" aria-label="Folders">
            {[{ id: "all", name: "All", count: library.counts.all }, { id: "unfiled", name: "Unfiled", count: library.counts.unfiled },
              ...library.folders.map(folder => ({ id: folder.id, name: folder.name, count: folder.count }))]
              .map(option => <button type="button" key={option.id} className="chip" aria-pressed={filter === option.id}
                onClick={() => setFilter(option.id)}>{option.name} <span className="chip-count">{option.count}</span></button>)}
          </nav>
          <label className="search-field inset">
            <Icon name="search" />
            <span className="visually-hidden">Search saved stories</span>
            <input type="search" enterKeyHint="search" autoCapitalize="none" placeholder="Search saved" value={query} maxLength={100}
              onChange={event => setQuery(event.target.value)} />
          </label>
        </>}
        {list.error != null && <div className="row-buttons">
          <InlineError>{libraryMessage(list.error)}</InlineError>
          <RetryButton error={list.error} onRetry={list.reload} />
        </div>}
        {firstLoad
          ? <SavedSkeleton />
          : list.bookmarks.length === 0
            ? list.error == null && <Notice title={empty.title}>
                <p>{empty.text}</p>
                {(query || filter !== "all") && !nothingSaved && <div className="row-buttons">
                  <button type="button" className="button secondary" onClick={() => { setQuery(""); setFilter("all"); }}>Show all</button>
                </div>}
              </Notice>
            : <>
                {list.bookmarks.length > LONG_LIST
                  ? <SavedList bookmarks={list.bookmarks} folders={library.folders} />
                  : list.bookmarks.map(bookmark => <SavedRow key={bookmark.itemId} bookmark={bookmark} folders={library.folders} />)}
                {list.next && <MoreTrigger onReach={list.more} loading={list.loading} />}
              </>}
      </div>
    </PageScroller>
  </>;
}

/** Asks for the next page when it comes within about ten rows of the screen. */
function MoreTrigger({ onReach, loading }: { onReach(): void; loading: boolean }) {
  const element = useRef<HTMLDivElement>(null);
  const reach = useRef(onReach);
  reach.current = onReach;
  useEffect(() => {
    const target = element.current;
    if (!target) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) reach.current();
    }, { rootMargin: "0px 0px 700px 0px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [loading]);
  const shown = useShownLoading(loading);
  return <div ref={element} className="more-trigger" aria-busy={loading}>
    {shown && <span className="spinner" aria-label="Loading more saved stories" />}
  </div>;
}

/** A long library: only the rows near the visible part are drawn, with spacers for the rest. */
function SavedList({ bookmarks, folders }: { bookmarks: SavedEntry[]; folders: Folder[] }) {
  const byKey = useMemo(() => new Map(bookmarks.map(bookmark => [bookmark.itemId, bookmark])), [bookmarks]);
  const keys = useMemo(() => bookmarks.map(bookmark => bookmark.itemId), [bookmarks]);
  const renderItem = useCallback((key: string) => {
    const bookmark = byKey.get(key);
    return bookmark ? <SavedRow bookmark={bookmark} folders={folders} /> : null;
  }, [byKey, folders]);
  return <VirtualList id="saved" keys={keys} estimateHeight={66} renderItem={renderItem} />;
}

function SavedRow({ bookmark, folders }: { bookmark: SavedEntry; folders: Folder[] }) {
  const { navigate } = useRouter();
  const openRow = useRowOpen("unreadable" in bookmark ? null : bookmark.snapshot.discussionUrl);
  if ("unreadable" in bookmark) return <UnreadableRow bookmark={bookmark} />;
  const story = bookmark.snapshot;
  const names = bookmark.folderIds.flatMap(id => folders.find(folder => folder.id === id)?.name ?? []);
  return <article className="story saved tappable" {...openRow}>
    <div className="story-body">
      <StoryTitle title={story.title} articleUrl={story.articleUrl} discussionUrl={story.discussionUrl} />
      {bookmark.note && <p className="saved-note">{bookmark.note}</p>}
      <Meta parts={[
        domainOf(story.articleUrl),
        story.submitter,
        <span className="categories">{names.length > 0 ? names.join(", ") : "Unfiled"}</span>,
      ]} />
    </div>
    {/* The snapshot keeps no comment count, so the way into the thread is the icon alone, with no pill. */}
    <Link url={story.discussionUrl} className="comments-chip bare" label={`Discussion: ${story.title}`}><Icon name="comment" /></Link>
    <button type="button" className="icon-button save-button" aria-label={`Edit saved story: ${story.title}`} onClick={() =>
      navigate({ screen: "save", params: { snapshot: JSON.stringify(story) } })}>
      <Icon name="bookmark" filled />
    </button>
  </article>;
}

/** A saved record this version of the applet cannot read: it stays listed, with Remove. */
function UnreadableRow({ bookmark }: { bookmark: UnreadableBookmark }) {
  const [busy, run] = useBusy();
  const { show } = useToast();
  const remove = () => void run(async () => {
    try {
      await removeStory(bookmark.itemId);
      show({ text: "Removed from Saved" });
    } catch (error) {
      show({ text: `Couldn't remove it. ${libraryMessage(error)}` });
    }
  });
  return <article className="story saved">
    <div className="story-body">
      <p className="story-title">Saved story in an unsupported format</p>
      {bookmark.note && <p className="saved-note">{bookmark.note}</p>}
      <Meta parts={[<span>HN item {bookmark.itemId}</span>, <span>Its data has been preserved.</span>]} />
    </div>
    <button type="button" className="text-button danger-text" disabled={busy} aria-busy={busy} onClick={remove}>
      {busy ? "Removing…" : "Remove"}
    </button>
  </article>;
}
