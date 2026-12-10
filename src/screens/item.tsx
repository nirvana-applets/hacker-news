import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCommand, useRouter, VirtualList } from "@nirvanacp/sdk/react";
import type { CommentEntry } from "../model";
import { FEEDS, THREAD_PARTS, threadPartKey, type ItemValue } from "../shared/feeds";
import { useData, useFeed } from "../ui/data";
import { shownParts, type FeedSnapshot } from "../data/index.ts";
import { CommentRow, StoryRow } from "../components/story";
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
  const showCommentForm = useCommand("showCommentForm");
  const { viewWebsite } = useRouter();
  const { show } = useToast();
  const open = useOpenUrl();
  const [commenting, runComment] = useBusy();
  const [reading, runRest] = useBusy();
  const [holding, setHolding] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const { ancestors, replies } = useMemo(() => threadOf(thread.items), [thread.items]);
  const signedIn = useSignedIn(page);
  const here = onScreen(page, "item");
  const data = here ? head : null;
  const id = data?.story?.id ?? data?.comment?.id ?? page.params.id ?? "";
  const storyId = data?.comment?.onStory?.id ?? id;

  // Callbacks read the latest thread through a ref so memo rows keep the same props.
  const latest = useRef({ ancestors, url: page.url });
  latest.current = { ancestors, url: page.url };

  // Scroll to a comment after its collapsed ancestors have opened.
  const order = useRef<readonly string[]>([]);
  useEffect(() => {
    if (!target || !container.current) return;
    const stop = jumpTo(container.current, order.current, target);
    setTarget(null);
    return stop;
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
      setTarget(comment);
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
    return entry ? <CommentRow entry={entry} storyId={storyId} signedIn={signedIn}
      collapsed={collapsed.has(key)} hidden={replies.get(key) ?? 0} onToggle={toggle} onLink={follow} /> : null;
  }, [byId, storyId, signedIn, collapsed, replies, toggle, follow]);

  const { busy, failed: refreshFailed, retry } = useRefresh(page);
  const failed = page.status === "error" || (here && story.status === "error");
  // A story read from a list draws its row at once; only the thread waits (see `knownStory`).
  const seed = !data && !failed && page.params.id ? knownStory(page.params.id) : undefined;
  const fadeIn = useSawLoading(!data && !failed && !seed);
  // "123 comments" rather than "discuss": the thread will open under a Comments heading.
  const seedHasComments = /^\d/.test((data?.story ?? seed)?.comments ?? "");
  const title = data?.comment && !data.story ? "Comment" : "Discussion";
  const headRow = <ScreenHead title={title} actions={<RefreshButton busy={busy} onRefresh={retry} />} />;

  // "No such item" only once this page published its head and it had none.
  const missing = here && !failed && delivered(story) && !page.stale && page.status === "ready";
  if (!data) return <>
    {headRow}
    {failed ? <LoadError error={page.error ?? story.error} site="Hacker News" />
      : missing ? <div className="screen"><Notice title="No such item"><p>Hacker News has no story or comment with this id.</p></Notice></div>
      : seed ? <PageScroller busy={busy}><div ref={container}>
        {/* The same children in the same places as the discussion below, so its nodes stay when the
            discussion lands: no remount, and the actions and heading do not move. */}
        {null}
        <StoryRow heading story={seed} signedIn={signedIn} />
        {null}
        {null}
        <div className="item-actions">
          {signedIn && <button type="button" className="button secondary" disabled><>Add a comment <WebsiteCue /></></button>}
          {!signedIn && <button type="button" className="button secondary" onClick={() => open(loginUrl(`item?id=${page.params.id}`))}>
            Sign in to comment <WebsiteCue />
          </button>}
        </div>
        {seedHasComments && <h2 className="section-title">Comments</h2>}
        {null}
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
  const goto = `item?id=${id}`;
  // "No comments yet" only once this page's comments have been read; until then the heading waits.
  // Until the first part arrives the thread keeps the skeleton (and the heading a count promises),
  // as the seeded screen drew it, instead of a blank that the comments then push into.
  const threadWaiting = here && entries.length === 0 && !delivered(comments) && comments.status !== "error";
  const heading = entries.length > 0 ? "Comments" : here && delivered(comments) ? "No comments yet"
    : threadWaiting && seedHasComments ? "Comments" : null;

  // Both actions open HN's own form or thread in this context, so they carry the website cue.
  const comment = () => void runComment(() => showCommentForm().then(result => {
    if (result.outcome === "failed") show({ text: "Couldn't open the comment form. Try again." });
    else viewWebsite();
  }, () => show({ text: "Couldn't open the comment form. Try again." })));
  const readRest = () => void runRest(() => showRest({ after: rest?.after ?? null }).then(result => {
    if (result.outcome === "failed") show({ text: "Couldn't open the rest of the thread. Try again." });
    else viewWebsite();
  }, () => show({ text: "Couldn't open the rest of the thread. Try again." })));

  return <>
    {headRow}
    <PageScroller busy={busy}>
      <div ref={container} className={fadeIn ? "reveal" : undefined}>
        {refreshFailed && <InlineError onRetry={retry}>Couldn't refresh. Showing the last copy.</InlineError>}
        {data.story && <StoryRow heading story={data.story} signedIn={signedIn} />}
        {data.comment && <CommentRow head entry={data.comment} storyId={storyId} signedIn={signedIn} onLink={follow} />}
        {data.text.length > 0 && <div className="toptext"><RichText parts={data.text} onLink={follow} /></div>}
        <div className="item-actions">
          {signedIn && data.canComment && <button type="button" className="button secondary" disabled={commenting} aria-busy={commenting} onClick={comment}>
            {commenting ? <><span className="spinner" aria-hidden="true" /> Opening…</> : <>Add a comment <WebsiteCue /></>}
          </button>}
          {!signedIn && <button type="button" className="button secondary" onClick={() => open(loginUrl(goto))}>
            Sign in to comment <WebsiteCue />
          </button>}
        </div>
        {heading && <h2 className="section-title">{heading}</h2>}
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
  </>;
}
