import type { Genesis } from "@nirvanacp/sdk";
import { createScheduler, feedStore, type FeedSnapshot, type FeedStore, type Store } from "@nirvanacp/sdk/data";
import { FEEDS, watchId, type SessionValue } from "../shared/feeds.ts";
import { createDraft, type Draft } from "./draft.ts";

export type { FeedSnapshot } from "@nirvanacp/sdk/data";
export type { Draft, DraftValue } from "./draft.ts";

/** The applet has one website context; every feed comes from its page. */
export const CONTEXT = "primary";

/** Feeds whose watches persist, so the last copy shows at once on the next start. */
const PERSISTED = new Set<string>([FEEDS.stories, FEEDS.comments, FEEDS.paging, FEEDS.session]);

/** How many keyed stores stay open; the least recently used closes past it. */
const OPEN_MAX = 40;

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
  /** The account HN's top bar showed last, or false while signed out; persisted. */
  session: FeedStore<never, SessionValue>;
  /** The Post draft, held in the applet until it is sent. */
  draft: Draft;
  close(): void;
}

export function createAppData(genesis: Genesis): AppData {
  // Stores sharing a scheduler change together, once per frame.
  const scheduler = createScheduler();
  const context = genesis.context(CONTEXT);
  const open = new Map<string, FeedStore<any, any>>();
  const session = feedStore<never, SessionValue>(context, FEEDS.session, { persist: true, scheduler });
  const draft = createDraft();

  return {
    feed<R, V>(name: string, key: string) {
      const id = watchId(name, key);
      let store = open.get(id);
      if (store) open.delete(id);
      else store = feedStore<R, V>(context, name, { key, id, persist: PERSISTED.has(name), scheduler });
      open.set(id, store);
      while (open.size > OPEN_MAX) {
        const [oldest, closing] = open.entries().next().value!;
        open.delete(oldest);
        closing.close();
      }
      return store as FeedStore<R, V>;
    },
    session,
    draft,
    close() {
      for (const store of open.values()) store.close();
      open.clear();
      session.close();
    },
  };
}

/** A store that never changes, for a screen without a page key. */
export const EMPTY_STORE: Store<FeedSnapshot<never, never>> = { subscribe: () => () => {}, getSnapshot: () => NO_FEED };
