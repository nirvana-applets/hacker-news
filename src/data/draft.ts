import type { Store } from "hacklet/sdk/data";

export interface DraftValue { title: string; url: string; text: string }

/** The Post draft: kept in the applet, and in its local storage so it outlives a restart, until it is sent or discarded. */
export interface Draft extends Store<DraftValue> {
  set(change: Partial<DraftValue>): void;
  bind(owner: string | false): void;
  clear(): boolean;
}

const KEY = "hn-bookmarks.draft";
const EMPTY: DraftValue = Object.freeze({ title: "", url: "", text: "" });

function read(key: string): DraftValue {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null") as Partial<DraftValue> | null;
    if (!raw || typeof raw !== "object") return EMPTY;
    const field = (value: unknown) => (typeof value === "string" ? value.slice(0, 10_000) : "");
    return { title: field(raw.title), url: field(raw.url), text: field(raw.text) };
  } catch {
    return EMPTY;
  }
}

export function createDraft(): Draft {
  // Never attribute the legacy shared key to whichever account happens to open first.
  let key: string | null = null;
  let value = EMPTY;
  const volatile = new Map<string, DraftValue>();
  const listeners = new Set<() => void>();
  const notify = () => { for (const listener of [...listeners]) listener(); };
  const write = (next: DraftValue): boolean => {
    if (!key) return false;
    let saved = false;
    try {
      if (next.title || next.url || next.text) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      volatile.delete(key);
      saved = true;
    } catch {
      // A failed delete must leave the draft and any receipt intact.
      if (next === EMPTY) return false;
      volatile.set(key, next);
    }
    value = next;
    notify();
    return saved;
  };
  return {
    bind(owner) {
      const next = owner === false ? KEY + ".guest" : KEY + ".account." + encodeURIComponent(owner);
      if (key === next) return;
      key = next;
      value = volatile.get(key) ?? read(key);
      notify();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => value,
    set: change => write({ ...value, ...change }),
    clear: () => write(EMPTY),
  };
}
