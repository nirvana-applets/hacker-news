import { ORIGIN } from "../model.ts";
import type { Hacklet } from "hacklet/sdk";
import { createScheduler, feedStore, type FeedSnapshot, type FeedStore, type Store } from "hacklet/sdk/data";
import { FEEDS, watchId, type SearchHit, type SessionValue, type Story } from "../shared/feeds.ts";
import { createDraft, type Draft } from "./draft.ts";
import { forgetStories, rememberStories, rememberStory } from "./known.ts";
import { shownParts } from "./parts.ts";

export type { FeedSnapshot } from "hacklet/sdk/data";
export type { Draft, DraftValue } from "./draft.ts";
export { shownParts };

/** The applet has one website context; every feed comes from its page. */
export const CONTEXT = "primary";

// Story rows include account-specific voting state. Read them again on a
// cold start until the runtime can prove the cached account before delivery.
/**
 * The host's watches the app holds outside the keyed stores: the session, the router's account
 * and ready watches (two while a handover runs), and one spare.
 */
const FIXED_WATCHES = 5;

/** What a screen reads while it has no page key yet. */
export const NO_FEED: FeedSnapshot<never, never> = Object.freeze({
  status: "loading", keys: [], items: [], value: null, complete: false, truncated: false, updatedAt: null, error: null,
});

/**
 * The data layer: stores with `subscribe` and `getSnapshot` and no UI framework, so any renderer
 * reads the same data (see `src/view/renderer.ts`).
 */
export interface AppData {
  /** The store of a keyed feed for one page key, opened on first use and kept while used recently. */
  feed<R = unknown, V = unknown>(name: string, key: string): FeedStore<R, V>;
  /** Closes the store of a keyed feed, so the next `feed` call opens a new watch: Retry for one feed. */
  reopen(name: string, key: string): void;
  /** The account HN's top bar showed last, or false while signed out. */
  session: FeedStore<never, SessionValue>;
  /** The Post draft, held in the applet until it is sent. */
  draft: Draft;
  votes: Store<ReadonlyMap<string, boolean>> & {
    reserve(id: string, desired: boolean): (() => void) | null;
  };
  /**
   * Bumped when HN shows another account (or none) than before: every keyed store closed, so
   * screens reading `feed` open fresh ones and never show the last account's votes or lists.
   */
  epoch: Store<number>;
  /**
   * The applet screen to open once HN's login page signed the person in: Post's Sign in sets it
   * (`seen` once the context showed `/login`), the shell opens it and clears it.
   */
  afterSignIn: { screen: string | null; seen: boolean };
  close(): void;
}

export function createAppData(hacklet: Hacklet): AppData {
  // Stores sharing a scheduler change together, once per frame.
  const scheduler = createScheduler();
  const context = hacklet.context(CONTEXT);
  context.restWhenIdle?.(true);
  // How many keyed stores stay open; the least recently used closes past it. Each holds one of the
  // context's watches, and Hacklet refuses a watch past `watchesMax`, silently, until the app restarts.
  // A long thread alone opens up to `THREAD_PARTS`.
  const openMax = Math.max(1, hacklet.limits.watchesMax - FIXED_WATCHES);
  const open = new Map<string, FeedStore<any, any>>();
  // The story lists' stores fill the table of known stories (see `rememberStory`) as they change.
  const learning = new Map<string, () => void>();
  const learn = (id: string, name: string, store: FeedStore<any, any>) => {
    const read = name === FEEDS.stories ? () => rememberStories(store.getSnapshot().items as Story[])
      : name === FEEDS.hits ? () => { for (const hit of store.getSnapshot().items as SearchHit[]) if (hit.kind === "story") rememberStory(hit.story); }
      : null;
    if (!read) return;
    read();
    learning.set(id, store.subscribe(read));
  };
  const shut = (id: string, store: FeedStore<any, any>) => {
    learning.get(id)?.();
    learning.delete(id);
    store.close();
  };
  const session = feedStore<never, SessionValue>(context, FEEDS.session, { scheduler });
  const draft = createDraft();
  let wishes = new Map<string, boolean>();
  const publishVotes = (next: Map<string, boolean>) => {
    wishes = next;
    scheduler.schedule();
  };

  // The account the data in the stores belongs to: the kept session at first, then what HN shows.
  const nameOf = (value: SessionValue | null) => (value === null ? null : value === false ? false : value.name);
  const initial = session.getSnapshot();
  let account = initial.status === "ready" ? nameOf(initial.value) : null;
  if (account !== null) draft.bind(account);
  let epoch = 0;
  const epochListeners = new Set<() => void>();
  const unwatchSession = session.subscribe(() => {
    const snapshot = session.getSnapshot();
    const now = nameOf(snapshot.value);
    if (snapshot.status !== "ready" || now === null || now === account) return;
    const changed = account !== null;
    account = now;
    draft.bind(now);
    if (!changed) return;
    for (const [id, store] of open) shut(id, store);
    open.clear();
    shownParts.clear();
    forgetStories();
    // Drops the copies Hacklet and the watches kept of the last account's pages, the persisted ones too.
    context.forget({ retireSource: true });
    // A new document cannot keep vote arrows or late responses of the old session.
    void context.navigate(ORIGIN + "/news", { mode: "replace" }).catch(() => {
      // Remain unbound until the next successful navigation.
    });
    epoch += 1;
    publishVotes(new Map());
    for (const listener of epochListeners) listener();
  });

  return {
    feed<R, V>(name: string, key: string) {
      const id = watchId(name, key);
      let store = open.get(id);
      if (store) open.delete(id);
      else {
        store = feedStore<R, V>(context, name, { key, id, scheduler, windowed: name === FEEDS.comments });
        learn(id, name, store);
      }
      open.set(id, store);
      while (open.size > openMax) {
        const [oldest, closing] = open.entries().next().value!;
        open.delete(oldest);
        shut(oldest, closing);
      }
      return store as FeedStore<R, V>;
    },
    reopen(name: string, key: string) {
      const id = watchId(name, key);
      const store = open.get(id);
      if (store) shut(id, store);
      open.delete(id);
    },
    session,
    draft,
    votes: {
      subscribe: scheduler.listen,
      getSnapshot: () => wishes,
      reserve(id, desired) {
        if (wishes.has(id) || wishes.size >= 64) return null;
        const owner = epoch;
        publishVotes(new Map(wishes).set(id, desired));
        return () => {
          if (owner !== epoch) return;
          const next = new Map(wishes);
          next.delete(id);
          publishVotes(next);
        };
      },
    },
    afterSignIn: { screen: null, seen: false },
    epoch: {
      subscribe(listener) { epochListeners.add(listener); return () => epochListeners.delete(listener); },
      getSnapshot: () => epoch,
    },
    close() {
      unwatchSession();
      for (const [id, store] of open) shut(id, store);
      open.clear();
      session.close();
    },
  };
}

/** A store that never changes, for a screen without a page key. */
export const EMPTY_STORE: Store<FeedSnapshot<never, never>> = { subscribe: () => () => {}, getSnapshot: () => NO_FEED };
