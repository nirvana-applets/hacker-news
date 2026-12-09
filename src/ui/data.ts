import { createContext, useContext } from "react";
import { useStore } from "@nirvanacp/sdk/react";
import { EMPTY_STORE, type AppData, type FeedSnapshot } from "../data/index.ts";

export const DataContext = createContext<AppData | null>(null);

/** The data layer, for screens. */
export function useData(): AppData {
  const data = useContext(DataContext);
  if (!data) throw new Error("useData needs the app's DataContext");
  return data;
}

/**
 * A keyed feed of the page `key` names (see `pageKey`). Without a key, such as while the context
 * shows another screen's page, it reads as loading.
 */
export function useFeed<R = unknown, V = unknown>(name: string, key: string | null): FeedSnapshot<R, V> {
  const data = useData();
  // A new account closed the stores: read again, from fresh ones.
  useStore(data.epoch);
  return useStore(key ? data.feed<R, V>(name, key) : EMPTY_STORE) as FeedSnapshot<R, V>;
}
