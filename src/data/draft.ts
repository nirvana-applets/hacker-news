import type { Store } from "@nirvanacp/sdk/data";

export interface DraftValue { title: string; url: string; text: string }

/** The Post draft: kept in the applet, and in its local storage so it outlives a restart, until it is sent or discarded. */
export interface Draft extends Store<DraftValue> {
  set(change: Partial<DraftValue>): void;
  clear(): void;
}

const KEY = "hn-bookmarks.draft";
const EMPTY: DraftValue = Object.freeze({ title: "", url: "", text: "" });

function read(): DraftValue {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<DraftValue> | null;
    if (!raw || typeof raw !== "object") return EMPTY;
    const field = (value: unknown) => (typeof value === "string" ? value.slice(0, 10_000) : "");
    return { title: field(raw.title), url: field(raw.url), text: field(raw.text) };
  } catch {
    return EMPTY;
  }
}

export function createDraft(): Draft {
  let value = read();
  const listeners = new Set<() => void>();
  const write = (next: DraftValue) => {
    value = next;
    try {
      if (next.title || next.url || next.text) localStorage.setItem(KEY, JSON.stringify(next));
      else localStorage.removeItem(KEY);
    } catch { /* storage unavailable: the draft lasts this session */ }
    for (const listener of [...listeners]) listener();
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    getSnapshot: () => value,
    set: change => write({ ...value, ...change }),
    clear: () => write(EMPTY),
  };
}
