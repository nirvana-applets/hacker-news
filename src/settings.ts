/**
 * The applet's settings, one document `app` in the `settings` collection of applet storage: the theme and reading size. Applet storage is the record; the browser copy in `ui/themes` only serves the
 * first paint, and the stored document wins when the two disagree.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useHacklet, useRecords } from "hacklet/sdk/react";
import { useToast } from "./ui/feedback";
import {
  appliedChoice, applyTheme, PAPER, mergeChoice, sameChoice, watchSystemScheme, type ThemeChoice,
} from "./ui/themes";

export type Settings = ThemeChoice & { textSize: "small" | "default" | "large" };
export const DEFAULT_SETTINGS: Settings = { ...PAPER, textSize: "default" };
const COLLECTION = "settings";
const KEY = "app";

/** The stored values over the defaults, field by field, so an older or damaged document never breaks a screen. */
export const merge = (stored: unknown): Settings => {
  const size = (stored as Partial<Settings> | null)?.textSize;
  return { ...(stored == null ? PAPER : mergeChoice(stored)), textSize: size === "small" || size === "large" ? size : "default" };
};
const matches = (a: Settings, b: Settings) => sameChoice(a, b) && a.textSize === b.textSize;

/** The stored document, once read; null until then, or while storage cannot be read. */
let stored: Settings | null = null;
/** A choice made here that the stored document does not carry yet. */
let pending: Settings | null = null;
let version = 0;
const listeners = new Set<() => void>();
const notify = () => { version++; for (const listener of [...listeners]) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** What shows: a choice being saved, else the stored one, else what the browser copy put on the document. */
const current = (): Settings => pending ?? stored ?? merge(appliedChoice());

/**
 * Reads the stored settings and keeps the document in their theme: applied once the document has
 * loaded, at once for a choice being saved, and again when the phone switches light and dark
 * while Solarized Auto is chosen. Runs once, in the app root.
 */
export function useAppliedTheme() {
  const records = useRecords<Settings>(COLLECTION);
  const record = records.records.find(entry => entry.key === KEY);
  const readable = !records.loading && !records.error;
  useEffect(() => {
    if (!readable) return;
    stored = merge(record?.value);
    // A saved choice settles once the reread shows it.
    if (pending && matches(pending, stored)) pending = null;
    notify();
  }, [readable, record]);
  useSyncExternalStore(subscribe, () => version);
  const choice = current();
  const { theme, solarized, textSize } = choice;
  useEffect(() => {
    const shown = { theme, solarized };
    // Storage wins over the browser copy, which `applyTheme` rewrites.
    applyTheme(shown);
    document.documentElement.dataset.textSize = textSize;
    return (theme === "paper" || theme === "solarized") && solarized === "auto" ? watchSystemScheme(() => applyTheme(shown)) : undefined;
  }, [theme, solarized, textSize]);
}

/** The settings writes in flight, one after another. */
let writing: Promise<void> = Promise.resolve();

/**
 * `[settings, save]`. `save` shows the choice at once and writes it over the document it reads
 * just before, checking that revision. A failed write puts the previous theme back and says so.
 */
export function useSettings(): [Settings, (next: Settings) => Promise<void>] {
  useSyncExternalStore(subscribe, () => version);
  const { storage } = useHacklet();
  const { show } = useToast();
  const save = useCallback((next: Settings) => {
    const choice = merge(next);
    pending = choice;
    notify();
    const run = writing.then(async () => {
      const { document } = await storage.get<Settings>(COLLECTION, KEY);
      await storage.commit({
        checks: [{ collection: COLLECTION, key: KEY, expectedRevision: document?.revision ?? null }],
        puts: [{ collection: COLLECTION, key: KEY, value: { ...merge(document?.value), ...choice } }],
      });
    }).catch(error => {
      // A later choice still being saved stays; only this one is taken back.
      if (pending && matches(pending, choice)) { pending = null; notify(); }
      show({ text: "Couldn't save settings" });
      throw error;
    });
    writing = run.catch(() => undefined);
    return run.catch(() => undefined);
  }, [storage, show]);
  return [current(), save];
}
