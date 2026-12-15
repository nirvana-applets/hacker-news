import { useEffect, useRef, useState } from "react";
import { useRouter } from "hacklet/sdk/react";
import { SEARCH_DATES, SEARCH_TYPES, searchOf, searchUrl, type SearchHit, type SearchQuery } from "../model";
import { FEEDS, type SearchMeta } from "../shared/feeds";
import { useFeed } from "../ui/data";
import { CommentRow, StoryRow } from "../components/story";
import { InlineError } from "../components/states";
import { PageScroller, RefreshButton, ScreenHead, useOpenUrl } from "../ui/frame";
import "./search.css";
import { Icon } from "../ui/icons";
import { ResultsSkeleton } from "../ui/skeletons";
import { LoadError, Notice, useSawLoading } from "../ui/states";
import { dataOf, onScreen, useRefresh, useSignedIn, usePageStatus, useScreenKey, viewOf } from "../screen";

/** Results from HN's search site. A story opens like a Home story; a comment opens its thread. */
export function ResultsScreen() {
  const page = usePageStatus();
  const { navigate } = useRouter();
  const key = useScreenKey("results");
  const results = useFeed<SearchHit>(FEEDS.hits, key);
  const meta = useFeed<never, SearchMeta>(FEEDS.results, key).value;
  const total = meta?.total ?? null;
  const next = meta?.more ?? null;
  const open = useOpenUrl();
  const current = searchOf(page.url);
  const signedIn = useSignedIn(page);
  const here = onScreen(page, "results");
  const hits = here ? results.items : [];
  const { busy, failed: refreshFailed, retry } = useRefresh(page);
  // "No results" only once the results reader has read this search on a settled page.
  const view = viewOf(page, [dataOf(here, results)]);
  const fadeIn = useSawLoading(view === "loading");
  const change = (patch: Partial<SearchQuery>) => current && navigate({ url: searchUrl({ ...current, ...patch, page: 0 }), mode: "replace" });

  return <>
    <PageScroller busy={busy} className="search-results">
      {view === "error" ? <LoadError error={page.error ?? results.error} site="Hacker News search" />
        : view === "loading" ? <ResultsSkeleton />
        : view === "empty" ? <Notice title="No results">
            <p>No matches for these filters. Try a different date or search term.</p>
            {current?.type === "story" && <div className="row-buttons">
              <button type="button" className="button secondary" onClick={() => change({ type: "comment" })}>Search comments</button>
            </div>}
          </Notice>
        : <div className={fadeIn ? "reveal" : undefined}>
          {refreshFailed && <InlineError onRetry={retry}>Couldn't refresh. Showing the last results.</InlineError>}
          {total && <p className="meta total">{total}{meta?.timing && ` · ${meta.timing}`}{current && current.page > 0 ? ` · page ${current.page + 1}` : ""}</p>}
          {hits.map(found => found.kind === "story"
            ? <StoryRow key={found.story.id} story={found.story} signedIn={signedIn} rank={false} highlight={current?.query} />
            : <CommentRow key={found.comment.id} head entry={found.comment} storyId={found.comment.onStory?.id ?? found.comment.id}
                signedIn={signedIn} onLink={open} />)}
          {current && (next || current.page > 0) && <Pages current={current} meta={meta} disabled={page.stale} />}
        </div>}
    </PageScroller>
  </>;
}

function Pages({ current, meta, disabled }: { current: SearchQuery; meta: SearchMeta | null; disabled: boolean }) {
  const { navigate } = useRouter();
  const go = (page: number) => navigate({ url: searchUrl({ ...current, page }) });
  const last = Math.max(current.page + (meta?.more ? 1 : 0), (meta?.pages ?? 0) - 1);
  const first = Math.max(0, Math.min(current.page - 2, last - 4));
  return <nav className="search-pages" aria-label="Result pages">
    <button disabled={disabled || !current.page} aria-label="Previous page" onClick={() => go(current.page - 1)}>‹</button>
    {Array.from({ length: Math.min(5, last + 1) }, (_, i) => first + i).map(n =>
      <button key={n} disabled={disabled} aria-current={current.page === n ? "page" : undefined}
        onClick={() => n !== current.page && go(n)}>{n + 1}</button>)}
    <button disabled={disabled || !meta?.more} aria-label="Next page" onClick={() => go(current.page + 1)}>›</button>
  </nav>;
}

function localDate(time: number) {
  const date = new Date(time);
  return new Date(time - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/** A replacement creates a new result screen. Keep the editor outside that stack. */
export function SearchControls({ current }: { current: SearchQuery }) {
  const { navigate, status, active } = useRouter();
  const [text, setText] = useState(current.query);
  const [custom, setCustom] = useState(false);
  const [from, setFrom] = useState(() => localDate(current.dateStart ? current.dateStart * 1000 : Date.now() - 604800000));
  const [to, setTo] = useState(() => localDate(current.dateEnd ? current.dateEnd * 1000 - 1 : Date.now()));
  const firstDate = current.dateStart === undefined ? null : localDate(current.dateStart * 1000);
  const lastDate = current.dateEnd === undefined ? null : localDate(current.dateEnd * 1000 - 1);
  const editRange = () => {
    if (firstDate && lastDate) { setFrom(firstDate); setTo(lastDate); }
    setCustom(true);
  };
  const timer = useRef<number | undefined>(undefined);
  const composing = useRef(false);
  const editing = useRef(false);
  const page = status(active);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!editing.current) setText(current.query);
  }, [current.query]);
  const apply = (patch: Partial<SearchQuery>, query = text) => {
    clearTimeout(timer.current);
    editing.current = false;
    const url = searchUrl({ ...current, query, page: 0, ...patch });
    if (url !== searchUrl(current)) navigate({ url, mode: "replace" });
  };
  const update = (value: string) => {
    clearTimeout(timer.current);
    setText(value);
    editing.current = true;
    if (!composing.current) timer.current = window.setTimeout(() => apply({ prefix: true }, value), 320);
  };
  const select = (label: string, options: Record<string, string>, value: string, change: (id: string) => void) =>
    <label className="search-filter">
      {options[value]}<Icon name="chevron" />
      <select aria-label={label} value={value} onChange={event => change(event.target.value)}>
        {Object.entries(options).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>;
  return <section className="algolia">
    <ScreenHead title="Search" actions={<><span className="provider">Powered by <b>Algolia</b></span>
      <RefreshButton busy={page.status === "loading"} /></>} />
    <form role="search" className="search-field" onSubmit={event => {
      event.preventDefault();
      if (composing.current) return;
      apply({ prefix: false });
      event.currentTarget.querySelector("input")?.blur();
    }}>
      <Icon name="search" />
      <input aria-label="Search Hacker News" type="search" inputMode="search" enterKeyHint="search"
        placeholder="Search by title, URL or author" value={text} maxLength={200} autoCapitalize="none" autoCorrect="off"
        spellCheck={false} onChange={event => update(event.target.value)}
        onCompositionStart={() => { composing.current = true; clearTimeout(timer.current); }}
        onCompositionEnd={event => { composing.current = false; update(event.currentTarget.value); }} />
    </form>
    <div className="search-filters">
      {select("Content", SEARCH_TYPES, current.type, type => apply({ type: type as SearchQuery["type"] }))}
      {select("Sort", { byPopularity: "Popularity", byDate: "Date" }, current.sort, sort => apply({ sort: sort as SearchQuery["sort"] }))}
      {select("Period", SEARCH_DATES, custom ? "custom" : current.dateRange, range => {
        if (range === "custom") return editRange();
        setCustom(false);
        apply({ dateRange: range as SearchQuery["dateRange"] });
      })}
    </div>
    {!custom && current.dateRange === "custom" && <button className="edit-dates" onClick={editRange}>Edit dates · {firstDate} – {lastDate}</button>}
    {custom && <form className="search-dates" onSubmit={event => {
      event.preventDefault();
      const end = new Date(to + "T00:00:00");
      end.setDate(end.getDate() + 1);
      apply({ dateRange: "custom", dateStart: new Date(from + "T00:00:00").getTime() / 1000, dateEnd: end.getTime() / 1000 });
      setCustom(false);
    }}>
      <label>From<input type="date" required min="2006-01-01" max={to} value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label>To<input type="date" required min={from} max={localDate(Date.now())} value={to} onChange={event => setTo(event.target.value)} /></label>
      <button type="button" onClick={() => setCustom(false)}>Cancel</button>
      <button className="button" disabled={!from || !to || from > to}>Apply</button>
    </form>}
  </section>;
}
