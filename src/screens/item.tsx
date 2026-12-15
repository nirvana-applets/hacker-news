import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCommand, useRouter, useStore, VirtualList } from "hacklet/sdk/react";
import { itemUrl, type CommentEntry } from "../model";
import { FEEDS, THREAD_PARTS, threadPartKey, type ItemValue } from "../shared/feeds";
import { useData, useFeed } from "../ui/data";
import { shownParts, type FeedSnapshot } from "../data/index.ts";
import { StoryActions } from "../components/story";
import { DiscussionComment, DiscussionStory } from "./discussion";
import { Icon } from "../ui/icons";
import "./discussion.css";
import { InlineError } from "../components/states";
import { loginUrl, RichText } from "../components/ui";
import { MIN_BUSY_MS, useBusy, useToast } from "../ui/feedback";
import { PageScroller, RefreshButton, ScreenHead, useOpenUrl } from "../ui/frame";
import { ItemSkeleton, ThreadSkeleton } from "../ui/skeletons";
import { knownStory } from "../data/known.ts";
import { LoadError, Notice, useSawLoading, WebsiteCue } from "../ui/states";
import { delivered, onScreen, useRefresh, useSignedIn, usePageStatus, useScreenKey } from "../screen";

/** For each comment, the ids of its ancestors (from the depths in page order) and how many replies it holds. */
function threadOf(comments: readonly CommentEntry[]) {
  const ancestors = new Map<string, string[]>();
  const replies = new Map<string, number>();
  const path: { id: string; depth: number }[] = [];
  for (const entry of comments) {
    const key = entry.id;
    while (path.length > 0 && path[path.length - 1].depth >= entry.depth) path.pop();
    ancestors.set(key, path.map(parent => parent.id));
    for (const parent of path) replies.set(parent.id, (replies.get(parent.id) ?? 0) + 1);
    path.push({ id: key, depth: entry.depth });
  }
  return { ancestors, replies };
}

const NO_COMMENTS: readonly CommentEntry[] = [];

/** A comment row's expected height before it is measured. */
const COMMENT_HEIGHT = 120;
/** How many frames a jump to a comment in the thread may take to bring it in. */
const JUMP_FRAMES = 30;

/**
 * Scrolls the thread to a comment. The thread renders only the rows near the view, so a comment
 * far away is not in the document yet: each frame scrolls towards it, by the rendered rows'
 * average height, until the list renders it, then brings it to the top.
 */
function jumpTo(container: HTMLElement, order: readonly string[], target: string): () => void {
  const index = order.indexOf(target);
  let frame = 0;
  let left = JUMP_FRAMES;
  const step = () => {
    frame = 0;
    const element = container.querySelector(`[id="comment-${target}"]`);
    if (element) { element.scrollIntoView({ block: "start" }); return; }
    const rows = [...container.querySelectorAll<HTMLElement>("[data-key]")];
    const scroller = container.closest<HTMLElement>(".screen");
    if (index < 0 || rows.length === 0 || !scroller || --left <= 0) return;
    const first = order.indexOf(rows[0]!.dataset.key!);
    const last = order.indexOf(rows[rows.length - 1]!.dataset.key!);
    const average = (rows[rows.length - 1]!.getBoundingClientRect().bottom - rows[0]!.getBoundingClientRect().top) / rows.length;
    const rowsAway = index < first ? index - first : index - last;
    scroller.scrollTop += rowsAway * (average || COMMENT_HEIGHT);
    frame = requestAnimationFrame(step);
  };
  step();
  return () => cancelAnimationFrame(frame);
}

/** How long a thread part may take to arrive before the screen offers Retry. */
const PART_WAIT_MS = 10_000;

/**
 * The thread's parts (see `threadPartKey`): the first always, the next ones as the person asks
 * for them. Comments join in page order up to the first part that has not arrived; that part is
 * `loading`, or `failed` once its watch fails or takes longer than PART_WAIT_MS. Every part
 * lives in the same HN document, so loading one never navigates and the scroll position stays.
 */
function useThreadParts(key: string | null, parts: number) {
  const data = useData();
  // The count starts from the one kept for this page (see `shownParts`), and again when the key changes.
  const [shown, setShown] = useState(() => ({ key, asked: shownParts.get(key) }));
  if (shown.key !== key) setShown({ key, asked: shownParts.get(key) });
  const asked = shown.key === key ? shown.asked : shownParts.get(key);
  const [attempt, setAttempt] = useState(0);
  const [late, setLate] = useState<number | null>(null);
  const wanted = Math.max(1, Math.min(asked, parts));
  const snapshots: FeedSnapshot<CommentEntry, unknown>[] = [];
  // A fixed number of calls in a fixed order, so the hooks stay the same between renders.
  for (let index = 0; index < THREAD_PARTS; index++) {
    snapshots.push(useFeed<CommentEntry>(FEEDS.thread, key && index < wanted ? threadPartKey(key, index) : null));
  }
  const first = snapshots[0];
  let loaded = 0;
  while (loaded < wanted && snapshots[loaded].status !== "loading" && snapshots[loaded].status !== "error") loaded++;
  // Parts after the first wait for the person; a failed first part is the screen's own error.
  const pending = loaded < wanted && loaded > 0 ? loaded : null;
  const failed = pending !== null && (snapshots[pending].status === "error" || late === pending);
  const count = Math.max(loaded, first.items.length > 0 ? 1 : 0);
  const lists = snapshots.map((snapshot, index) => (index < count ? snapshot.items : null));
  // The dependencies are the parts' item arrays, always THREAD_PARTS of them.
  const items = useMemo(() => lists.flatMap(list => list ?? []), lists);

  useEffect(() => {
    if (pending === null || failed) return;
    const timer = window.setTimeout(() => setLate(pending), PART_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [pending, failed, attempt]);

  const more = useCallback(() => {
    const next = Math.min(THREAD_PARTS, asked + 1);
    if (key) shownParts.set(key, next);
    setShown({ key, asked: next });
  }, [key, asked]);
  const retry = useCallback(() => {
    if (key && pending !== null) data.reopen(FEEDS.thread, threadPartKey(key, pending));
    setLate(null);
    setAttempt(current => current + 1);
  }, [data, key, pending]);
  return { first, items, loaded, pending, failed, more, retry };
}

/**
 * A discussion (`/item?id=`): the story or comment at the top, then the thread. Comment rows
 * are `memo` components keyed by comment id; the callbacks they get keep their identity.
 */
export function ItemScreen() {
  const page = usePageStatus();
  const key = useScreenKey("item");
  const story = useFeed<never, ItemValue>(FEEDS.item, key);
  const head = story.value?.head ?? null;
  const parts = story.value?.parts ?? 1;
  const total = story.value?.total ?? 0;
  const thread = useThreadParts(key, parts);
  const comments = thread.first;
  const more = story.value?.more ?? null;
  const rest = story.value?.rest ?? null;
  const showRest = useCommand("showRest");
  const { viewWebsite, navigate } = useRouter();
  const session = useStore(useData().session).value;
  const [menu, setMenu] = useState(false);
  const { show } = useToast();
  const open = useOpenUrl();
  const [reading, runRest] = useBusy();
  const [holding, setHolding] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<{ id: string } | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const { ancestors, replies } = useMemo(() => threadOf(thread.items), [thread.items]);
  const signedIn = useSignedIn(page);
  const here = onScreen(page, "item");
  const data = here ? head : null;
  const id = data?.story?.id ?? data?.comment?.id ?? page.params.id ?? "";
  const owner = signedIn && session ? session.name : null;
  const storyTitle = data?.story?.title ?? data?.comment?.onStory?.title ?? "";
  const submitter = data?.story?.submitter ?? null;
  const reply = useCallback((entry?: CommentEntry) => {
    const parent = entry?.id ?? id;
    if (!owner) return open(loginUrl(entry ? "reply?id=" + parent + "&goto=" + encodeURIComponent("item?id=" + id) : "item?id=" + parent));
    navigate({ screen: "reply", params: {
      parent, owner, title: storyTitle, author: entry?.author ?? submitter ?? "",
      quote: entry?.parts.map(part => part.text).join("").slice(0, 500) ?? "",
      age: entry?.age ?? "", op: entry?.author && entry.author === submitter ? "yes" : "",
    } });
  }, [owner, open, navigate, storyTitle, submitter, id]);

  // Callbacks read the latest thread through a ref so memo rows keep the same props.
  const latest = useRef({ ancestors, url: page.url });
  latest.current = { ancestors, url: page.url };

  // Scroll to a comment after its collapsed ancestors have opened.
  const order = useRef<readonly string[]>([]);
  useEffect(() => {
    if (!target || !container.current) return;
    return jumpTo(container.current, order.current, target.id);
  }, [target]);

  /** A link to a comment on this page reveals it; anything else goes through the manifest. */
  const follow = useCallback((url: string) => {
    const { ancestors, url: pageUrl } = latest.current;
    const link = new URL(url);
    const comment = link.hash.slice(1);
    link.hash = "";
    const here = pageUrl ? new URL(pageUrl) : null;
    if (here) here.hash = "";
    if (comment && here && link.href === here.href && ancestors.has(comment)) {
      setCollapsed(current => new Set([...current].filter(entry => entry !== comment && !ancestors.get(comment)!.includes(entry))));
      setTarget({ id: comment });
    } else open(url);
  }, [open]);

  const toggle = useCallback((key: string) => setCollapsed(current => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  }), []);

  // The thread draws only the comments near the view (a long one holds hundreds), each a memo row.
  const entries = here ? thread.items : NO_COMMENTS;
  const visible = useMemo(() => entries.filter(entry => !ancestors.get(entry.id)?.some(parent => collapsed.has(parent))),
    [entries, ancestors, collapsed]);
  const keys = useMemo(() => visible.map(entry => entry.id), [visible]);
  order.current = keys;
  const byId = useMemo(() => new Map(entries.map(entry => [entry.id, entry])), [entries]);
  const renderComment = useCallback((key: string) => {
    const entry = byId.get(key);
    if (!entry) return null;
    const parent = ancestors.get(key)?.at(-1);
    const parentAuthor = parent ? byId.get(parent)?.author : data?.comment?.author;
    return <DiscussionComment entry={entry} submitter={submitter} owner={owner} onReply={reply} stale={page.stale}
      direct={!!owner && parentAuthor === owner && entry.author !== owner}
      collapsed={collapsed.has(key)} hidden={replies.get(key) ?? 0} onToggle={toggle} onLink={follow} />;
  }, [byId, owner, submitter, collapsed, replies, toggle, follow, reply, ancestors, data?.comment, page.stale]);
  const roots = useMemo(() => entries.filter(entry => !ancestors.get(entry.id)?.length), [entries, ancestors]);
  // Leave the story unobstructed until the reader scrolls into the discussion.
  const [readingThread, setReadingThread] = useState(false);
  useEffect(() => {
    const header = container.current?.querySelector(".discussion-story");
    const root = container.current?.closest(".screen");
    if (!header || !root || roots.length < 2) return;
    const observer = new IntersectionObserver(([entry]) => setReadingThread(!entry.isIntersecting), { root });
    observer.observe(header);
    return () => observer.disconnect();
  }, [data?.story?.id, roots.length]);
  const nextRoot = () => {
    const root = container.current;
    const scroller = root?.closest(".screen");
    if (!root || !scroller) return;
    const top = scroller.getBoundingClientRect().top;
    const current = [...root.querySelectorAll<HTMLElement>("[data-key]")].find(row => row.getBoundingClientRect().bottom > top);
    const first = current?.dataset.key;
    const active = current && current.getBoundingClientRect().top <= top + 2 && first && (ancestors.get(first)?.[0] ?? first);
    const index = roots.findIndex(row => row.id === active);
    const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
    const next = atEnd ? roots[0] : roots[index + 1] ?? roots[0];
    if (next) setTarget({ id: next.id });
  };

  const { busy, failed: refreshFailed, retry } = useRefresh(page);
  const failed = page.status === "error" || (here && story.status === "error");
  // A story read from a list draws its row at once; only the thread waits (see `knownStory`).
  const seed = !data && !failed && page.params.id ? knownStory(page.params.id) : undefined;
  const fadeIn = useSawLoading(!data && !failed && !seed);
  // "123 comments" rather than "discuss": the thread will open under a Comments heading.
  const seedHasComments = /^\d/.test((data?.story ?? seed)?.comments ?? "");
  const onStory = data?.comment?.onStory;
  const headRow = <ScreenHead title={data?.comment ? <>Thread
    {onStory && <button type="button" className="thread-context" onClick={() => open(itemUrl(onStory.id))}>{storyTitle}</button>}
  </> : "Comments"} actions={<>
    {data && (!signedIn || data.canComment) && <button type="button" className="icon-button" aria-label={signedIn ? "Add a comment" : "Sign in to comment"}
      onClick={() => reply(data.comment ?? undefined)}><Icon name="comment" /></button>}
    {data?.story ? <button type="button" className="icon-button discussion-menu" aria-label="Story actions" onClick={() => setMenu(true)}>•••</button>
      : !data?.comment && <RefreshButton busy={busy} onRefresh={retry} />}
  </>} />;

  // "No such item" only once this page published its head and it had none.
  const missing = here && !failed && delivered(story) && !page.stale && page.status === "ready";
  if (!data) return <>
    {headRow}
    {failed ? <LoadError error={page.error ?? story.error} site="Hacker News" />
      : missing ? <div className="screen"><Notice title="No such item"><p>Hacker News has no story or comment with this id.</p></Notice></div>
      : seed ? <PageScroller busy={busy} className="discussion"><div ref={container}>
        <DiscussionStory story={seed} signedIn={signedIn} stale hasText={false} />
        {seedHasComments && <h2 className="discussion-label">{seed.comments} · Top</h2>}
        <ThreadSkeleton heading={!seedHasComments} />
      </div></PageScroller>
      : <ItemSkeleton />}
  </>;

  // Every part read: HN's next page or the comments left on HN's page may follow.
  const allParts = thread.loaded >= parts;
  const left = Math.max(0, total - entries.length);
  const loadingPart = here && thread.pending !== null && !thread.failed;
  const loadMore = () => {
    setHolding(true);
    window.setTimeout(() => setHolding(false), MIN_BUSY_MS);
    thread.more();
  };
  const threadWaiting = here && entries.length === 0 && !delivered(comments) && comments.status !== "error";
  const heading = entries.length || (threadWaiting && seedHasComments)
    ? data.comment ? "Replies" : (data.story?.comments ?? "Comments") + " · Top"
    : here && delivered(comments) ? "No comments yet" : null;
  const readRest = () => void runRest(() => showRest({ after: rest?.after ?? null }).then(result => {
    if (result.outcome === "failed") show({ text: "Couldn't open the rest of the thread. Try again." });
    else viewWebsite();
  }, () => show({ text: "Couldn't open the rest of the thread. Try again." })));

  return <>
    {headRow}
    <PageScroller busy={busy} className="discussion">
      <div ref={container} className={fadeIn ? "reveal" : undefined}>
        {refreshFailed && <InlineError onRetry={retry}>Couldn't refresh. Showing the last copy.</InlineError>}
        {data.story && <DiscussionStory story={data.story} signedIn={signedIn} stale={page.stale} hasText={data.text.length > 0} />}
        {data.comment && <DiscussionComment entry={data.comment} owner={owner} stale={page.stale} submitter={submitter} onLink={follow} onReply={reply} />}
        {data.text.length > 0 && <div className="toptext"><RichText parts={data.text} onLink={follow} /></div>}
        {heading && <h2 className="discussion-label">{heading}</h2>}
        {here && comments.status === "error" && <InlineError>Some comments couldn't be read.</InlineError>}
        {threadWaiting ? <ThreadSkeleton heading={!seedHasComments} />
          : <VirtualList id={`thread:${key}`} keys={keys} estimateHeight={COMMENT_HEIGHT} renderItem={renderComment} />}
        {here && !allParts && <div className="more">
          {thread.failed ? <div className="more-error" role="alert">
            <p>Couldn't load more comments.</p>
            <button type="button" className="button secondary" onClick={thread.retry}>Retry</button>
          </div>
          : <button type="button" className="button secondary" disabled={loadingPart || holding} aria-busy={loadingPart || holding}
              onClick={loadMore}>
            {loadingPart || holding ? <><span className="spinner" aria-hidden="true" /> Loading comments…</>
              : <>Load more comments{left > 0 && <span className="more-count"> · {left} more</span>}</>}
          </button>}
        </div>}
        {more && allParts && <div className="more"><button type="button" className="button secondary" disabled={page.stale} onClick={() => open(more.url)}>
          Next page of comments
        </button></div>}
        {rest && here && allParts && <div className="more"><button type="button" className="button secondary" disabled={reading} aria-busy={reading} onClick={readRest}>
          {reading ? <><span className="spinner" aria-hidden="true" /> Opening…</>
            : <>Open the other {rest.count} {rest.count === 1 ? "comment" : "comments"} on the website <WebsiteCue /></>}
        </button></div>}
      </div>
    </PageScroller>
    {roots.length > 1 && (data.comment || readingThread) && <button type="button" className="discussion-next" onClick={nextRoot}>
      <Icon name="chevron" /> Next top-level comment
    </button>}
    {menu && data.story && <StoryActions story={data.story} signedIn={signedIn} close={() => setMenu(false)} />}
  </>;
}
