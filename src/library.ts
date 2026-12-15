/**
 * Saved stories and their folders, kept by the shared `bookmarks` servelet under the namespace `hn`.
 * One module store holds the folders, the counts and the saved ids, so every screen reads the same
 * state and a save shows on every row in the same frame. Lists of saved stories are read page by
 * page from the servelet, which also searches them.
 */
import { useEffect, useSyncExternalStore } from "react";
import { HackletError, serviceMessage } from "hacklet/sdk";
import { useAppResume, useHacklet, type Hacklet } from "hacklet/sdk/react";
import { hostOf, itemUrl, validItemId, type Story } from "./model";

/** The story fields a bookmark keeps. The servelet stores this object without reading it. */
export interface StorySnapshot {
  v: 1; kind: "hn.story";
  itemId: string; discussionUrl: string; articleUrl: string | null;
  title: string; submitter: string | null; truncated: boolean; capturedAtMs: number;
}

export interface Folder {
  id: string; name: string; color: string; position: number; count: number;
  revision: number; createdAtMs: number; updatedAtMs: number;
}

export interface Bookmark {
  itemId: string; url: string; snapshot: StorySnapshot; note: string; folderIds: string[];
  revision: number; savedAtMs: number; updatedAtMs: number;
}

/** A saved record whose snapshot this applet cannot read, such as one of a later format. */
export interface UnreadableBookmark { itemId: string; unreadable: true; note: string; folderIds: string[]; savedAtMs: number }

/** A row of Saved: a story, or a record kept as a placeholder because it cannot be read. */
export type SavedEntry = Bookmark | UnreadableBookmark;

type RawBookmark = Omit<Bookmark, "snapshot"> & { snapshot: unknown };

export interface Counts { all: number; unfiled: number }

/** The view of Saved a list shows: every story, the unfiled ones, or one folder's. */
export type FolderFilter = "all" | "unfiled" | string;

const SERVICE = "library";
const BASE = "/v1/namespaces/hn";
const LABEL = "Hacker News";
export const NOTE_LIMIT = 280;
const NAME_LIMIT = 80;

// ---- Requests -------------------------------------------------------------------------------

interface ErrorBody { error?: { code?: string; message?: string } }

/** A failure the servelet answered, with its own code as `reason`. */
export type LibraryError = HackletError & { reason?: string };

function failure(status: number, body: unknown): LibraryError {
  const detail = (body as ErrorBody | null)?.error;
  const code = status === 409 ? "CONFLICT" : status === 404 ? "NOT_FOUND" : status === 400 ? "INVALID_ARGUMENT" : "SERVICE_FAILURE";
  const error = new HackletError(code, detail?.message ?? "The bookmark store refused the request.") as LibraryError;
  error.reason = detail?.code;
  return error;
}

let session: Hacklet | null = null;

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (!session) throw new HackletError("SERVICE_FAILURE", "The library is not ready yet.");
  const response = await session.services.request<T>(SERVICE, BASE + path, body === undefined ? { method } : { method, body });
  if (response.status < 200 || response.status >= 300) throw failure(response.status, response.body);
  return response.body;
}

const reasonOf = (error: unknown) => (error as LibraryError | null)?.reason;
const changedElsewhere = () => new HackletError("CONFLICT", "This changed elsewhere. Try again.");

// ---- Snapshots ------------------------------------------------------------------------------

export const snapshotOf = (story: Story): StorySnapshot => ({
  v: 1,
  kind: "hn.story",
  itemId: story.id,
  discussionUrl: itemUrl(story.id),
  articleUrl: story.articleUrl,
  title: story.title,
  submitter: story.submitter,
  truncated: false,
  capturedAtMs: Date.now(),
});

/** The article's bare host, without `www.`: a saved snapshot keeps no copy of HN's site text. */
export const domainOf = hostOf;

const searchTextOf = (snapshot: StorySnapshot) =>
  [snapshot.title, snapshot.submitter ?? "", domainOf(snapshot.articleUrl) ?? ""].join(" ").trim();

/** Reads a snapshot the applet wrote, or null for anything else. */
export function readSnapshot(value: unknown): StorySnapshot | null {
  const v = value as Partial<StorySnapshot> | null;
  if (!v || typeof v !== "object" || !validItemId(v.itemId) || typeof v.title !== "string" || !v.title.trim()) return null;
  return {
    v: 1, kind: "hn.story", itemId: v.itemId, discussionUrl: itemUrl(v.itemId),
    articleUrl: typeof v.articleUrl === "string" && v.articleUrl ? v.articleUrl : null,
    title: v.title, submitter: typeof v.submitter === "string" && v.submitter ? v.submitter : null,
    truncated: v.truncated === true, capturedAtMs: typeof v.capturedAtMs === "number" ? v.capturedAtMs : 0,
  };
}

function readBookmark(raw: RawBookmark): Bookmark | null {
  const snapshot = readSnapshot(raw.snapshot);
  return snapshot ? { ...raw, snapshot, folderIds: raw.folderIds ?? [] } : null;
}

/** Trims a folder name to the form the servelet keeps, or throws a message for the user. */
export function folderName(raw: string): string {
  const name = raw.trim().replace(/\s+/gu, " ");
  if (!name || [...name].length > NAME_LIMIT) throw new HackletError("INVALID_ARGUMENT", "Use a folder name of 1 to 80 characters.");
  return name;
}

// ---- The store ------------------------------------------------------------------------------

export interface LibraryState {
  status: "idle" | "loading" | "ready" | "error";
  error: unknown;
  folders: Folder[];
  counts: Counts;
  savedIds: ReadonlySet<string>;
  /** Rises on every change, so lists of saved stories read again. */
  version: number;
}

/**
 * The saved ids, kept in this applet's local storage so Home can fill its Save icons without
 * starting the servelet (a WebAssembly runtime of about 50 MB). Only this applet writes its store,
 * so every write here keeps the copy current. Without a copy, Home reads the store instead.
 */
const SAVED_IDS_KEY = "hn:saved-ids:v1";

function readSavedIds(): Set<string> | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(SAVED_IDS_KEY) ?? "null");
    return Array.isArray(raw) && raw.every(id => typeof id === "string") ? new Set(raw) : null;
  } catch {
    return null;
  }
}

function writeSavedIds(ids: ReadonlySet<string>) {
  try { localStorage.setItem(SAVED_IDS_KEY, JSON.stringify([...ids])); } catch { /* storage unavailable: Home reads the store */ }
}

// The id index deliberately carries no folder metadata. Learn a story's first folder from
// bookmark pages and confirmed edits, without starting the servelet for every Home row.
const LABEL_KEY = "hn:saved-labels:v1";
type Label = { folderId: string; name: string };
const labels = new Map<string, Label>();
const cachedIds = readSavedIds();
try {
  const entries = JSON.parse(localStorage.getItem(LABEL_KEY) ?? "[]");
  if (Array.isArray(entries)) for (const [id, label] of entries) {
    if (cachedIds?.has(id) && typeof label?.folderId === "string" && typeof label.name === "string") labels.set(id, label);
  }
} catch { /* an absent or damaged cache falls back to Saved */ }

function persistLabels() {
  try { localStorage.setItem(LABEL_KEY, JSON.stringify([...labels])); } catch { /* optional cache */ }
}

function learnLabels(bookmarks: RawBookmark[]) {
  let changed = false;
  for (const { itemId, folderIds } of bookmarks) {
    const first = state.folders.find(folder => folder.id === folderIds?.[0]);
    if (first && labels.get(itemId)?.folderId !== first.id) {
      labels.set(itemId, { folderId: first.id, name: first.name });
      changed = true;
    } else if (!first && labels.delete(itemId)) changed = true;
  }
  if (changed) {
    persistLabels();
    for (const listener of listeners) listener();
  }
}

export function useSavedLabel(id: string) {
  return useSyncExternalStore(subscribe, () => labels.get(id)?.name ?? "Saved");
}

let state: LibraryState = { status: "idle", error: null, folders: [], counts: { all: 0, unfiled: 0 }, savedIds: cachedIds ?? new Set(), version: 0 };
const listeners = new Set<() => void>();

function set(change: Partial<LibraryState>, bump = true) {
  if (change.savedIds && change.savedIds !== state.savedIds) writeSavedIds(change.savedIds);
  if (change.folders || change.savedIds) {
    const names = change.folders && new Map(change.folders.map(folder => [folder.id, folder.name]));
    let changed = false;
    for (const [id, label] of labels) {
      if ((change.savedIds && !change.savedIds.has(id)) || (names && !names.has(label.folderId))) {
        labels.delete(id);
        changed = true;
      } else if (names && names.get(label.folderId) !== label.name) {
        labels.set(id, { ...label, name: names.get(label.folderId)! });
        changed = true;
      }
    }
    if (changed) persistLabels();
  }
  state = { ...state, ...change, version: bump ? state.version + 1 : state.version };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

interface LibraryBody { folders: Folder[]; counts: Counts }

let loading: Promise<void> | null = null;
let ensured = false;

/**
 * Saves and removals the servelet may not have answered yet, by item id, and a count that rises
 * whenever the saved ids change here. A reload reads the ids again when the count rose while it
 * read, and keeps the shown state of ids still being written, so it never undoes a newer change.
 */
const writing = new Map<string, number>();
let edits = 0;

async function writingId<T>(itemId: string, work: () => Promise<T>): Promise<T> {
  writing.set(itemId, (writing.get(itemId) ?? 0) + 1);
  try {
    return await work();
  } finally {
    const left = (writing.get(itemId) ?? 1) - 1;
    if (left > 0) writing.set(itemId, left); else writing.delete(itemId);
    edits++;
  }
}

async function readIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  let after: string | null = null;
  do {
    const page: { itemIds: string[]; next: string | null } =
      await request(`/bookmark-ids?limit=2000${after ? `&after=${encodeURIComponent(after)}` : ""}`);
    for (const id of page.itemIds) ids.add(id);
    after = page.next;
  } while (after);
  return ids;
}

const sameIds = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every(id => b.has(id));

/** Reads the folders, the counts and every saved id. Calls made while one runs share it. */
function load(): Promise<void> {
  if (loading) return loading;
  if (state.status !== "ready") set({ status: "loading" }, false);
  loading = (async () => {
    if (!ensured) {
      await request(``, "PUT", { label: LABEL });
      ensured = true;
    }
    const library = await request<LibraryBody>("");
    let ids: Set<string>;
    for (let pass = 1; ; pass++) {
      const seen = edits;
      ids = await readIds();
      if (seen === edits || pass === 3) break;
    }
    for (const id of writing.keys()) {
      if (state.savedIds.has(id)) ids.add(id); else ids.delete(id);
    }
    // Nothing changed: the lists of saved stories keep what they show.
    const same = sameIds(ids, state.savedIds) && library.counts.all === state.counts.all && library.counts.unfiled === state.counts.unfiled
      && JSON.stringify(library.folders) === JSON.stringify(state.folders);
    set(same ? { status: "ready", error: null } : { status: "ready", error: null, folders: library.folders, counts: library.counts, savedIds: ids }, !same);
  })().catch(error => {
    set({ status: state.status === "ready" ? "ready" : "error", error }, false);
  }).finally(() => { loading = null; });
  return loading;
}

/** Rereads the folders and counts only, after a write that changed them on the servelet. */
async function reloadFolders() {
  try {
    const library = await request<LibraryBody>("");
    set({ folders: library.folders, counts: library.counts });
  } catch {
    void load();
  }
}

function markSaved(itemId: string, saved: boolean) {
  const ids = new Set(state.savedIds);
  if (saved) ids.add(itemId); else ids.delete(itemId);
  edits++;
  set({ savedIds: ids });
}

// ---- Hook -----------------------------------------------------------------------------------

export interface Library extends LibraryState {
  isSaved(itemId: string): boolean;
  retry(): Promise<void>;
}

/** The library store; the first use reads it, and each return to the app reads it again. */
export function useLibrary(): Library {
  const hacklet = useHacklet();
  session = hacklet;
  const current = useSyncExternalStore(subscribe, () => state);
  useEffect(() => {
    if (state.status === "idle") void load();
  }, []);
  useAppResume(() => void load());
  return { ...current, isSaved: id => current.savedIds.has(id), retry: load };
}

/**
 * Whether one story is saved; a row that uses only this redraws only when its answer changes.
 * It reads the local copy of the saved ids, and the store only when there is no copy.
 */
export function useIsSaved(itemId: string): boolean {
  session = useHacklet();
  useEffect(() => {
    if (state.status === "idle" && !cachedIds) void load();
  }, []);
  return useSyncExternalStore(subscribe, () => state.savedIds.has(itemId));
}

/** How many stories are saved, from the same local copy of the saved ids as `useIsSaved`. */
export function useSavedCount(): number {
  session = useHacklet();
  useEffect(() => {
    if (state.status === "idle" && !cachedIds) void load();
  }, []);
  return useSyncExternalStore(subscribe, () => state.savedIds.size);
}

/** A sentence for a library failure. */
export function libraryMessage(error: unknown): string {
  if ((error as { code?: string } | null)?.code === "CONFIGURATION_REQUIRED") {
    return "Saved stories need the bookmark store. Reinstall the applet, or connect it under Service connections in the Hacklet menu.";
  }
  return serviceMessage(error);
}

// ---- Reads ----------------------------------------------------------------------------------

/** One saved story, or null when it is not saved. */
export async function getBookmark(itemId: string): Promise<Bookmark | null> {
  const raw = await getRaw(itemId);
  if (!raw) return null;
  learnLabels([raw]);
  const bookmark = readBookmark(raw);
  if (!bookmark) throw new HackletError("SERVICE_FAILURE", "This saved story has an unsupported format. Its data has been preserved.");
  return bookmark;
}

/** The stored record as the servelet keeps it, or null when it is not saved. */
async function getRaw(itemId: string): Promise<RawBookmark | null> {
  try {
    return await request<RawBookmark>(`/bookmarks/${encodeURIComponent(itemId)}`);
  } catch (error) {
    if (reasonOf(error) === "BOOKMARK_NOT_FOUND") return null;
    throw error;
  }
}

export interface SavedPage { bookmarks: SavedEntry[]; next: string | null }

/** One page of saved stories, newest first, in a folder and matching a search. */
export async function listSaved({ folder = "all", q = "", after = null, limit = 30 }: {
  folder?: FolderFilter; q?: string; after?: string | null; limit?: number;
}): Promise<SavedPage> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (folder !== "all") query.set("folder", folder);
  const text = q.trim();
  if (text) query.set("q", [...text].slice(0, 100).join(""));
  if (after) query.set("after", after);
  const page = await request<{ bookmarks: RawBookmark[]; next: string | null }>(`/bookmarks?${query}`);
  learnLabels(page.bookmarks);
  // A record this applet cannot read stays in the list, so the rows match the counts.
  return {
    bookmarks: page.bookmarks.map(raw => readBookmark(raw) ?? {
      itemId: raw.itemId, unreadable: true, note: raw.note ?? "", folderIds: raw.folderIds ?? [], savedAtMs: raw.savedAtMs,
    }),
    next: page.next,
  };
}

// ---- Writes ---------------------------------------------------------------------------------

/** Saves a story that is not saved yet. The row shows it saved at once and undoes that on failure. */
export function saveStory(snapshot: StorySnapshot, options: { folderIds?: string[]; note?: string; savedAtMs?: number } = {}): Promise<Bookmark> {
  markSaved(snapshot.itemId, true);
  return writingId(snapshot.itemId, () => putNew(snapshot, options));
}

async function putNew(snapshot: StorySnapshot, options: { folderIds?: string[]; note?: string; savedAtMs?: number }): Promise<Bookmark> {
  try {
    const raw = await request<RawBookmark>(`/bookmarks/${encodeURIComponent(snapshot.itemId)}`, "PUT", {
      url: snapshot.discussionUrl, snapshot, searchText: searchTextOf(snapshot),
      ...(options.note ? { note: options.note } : {}),
      ...(options.folderIds ? { folderIds: options.folderIds } : {}),
      ...(options.savedAtMs !== undefined ? { savedAtMs: options.savedAtMs } : {}),
      revision: null,
    });
    learnLabels([raw]);
    void reloadFolders();
    return readBookmark(raw) ?? { ...raw, snapshot, folderIds: raw.folderIds ?? [] };
  } catch (error) {
    // The save may or may not have landed when the answer was lost; the reread settles the icon.
    markSaved(snapshot.itemId, false);
    void load();
    throw error;
  }
}

/**
 * Changes a saved story: its folders, its note, and with `snapshot` its title and link. When the
 * record changed since it was read, the change is applied once more over the current record.
 */
export async function updateStory(previous: Bookmark, change: { folderIds: string[]; note: string; snapshot?: StorySnapshot }): Promise<Bookmark> {
  const put = (revision: number, snapshot: StorySnapshot) =>
    request<RawBookmark>(`/bookmarks/${encodeURIComponent(previous.itemId)}`, "PUT", {
      url: snapshot.discussionUrl, snapshot, searchText: searchTextOf(snapshot),
      note: change.note, folderIds: change.folderIds, revision,
    });
  let raw;
  let sent = change.snapshot ?? previous.snapshot;
  try {
    raw = await put(previous.revision, sent);
  } catch (error) {
    if (reasonOf(error) !== "REVISION_CONFLICT") throw error;
    const current = await getBookmark(previous.itemId);
    if (!current) { markSaved(previous.itemId, false); throw changedElsewhere(); }
    sent = change.snapshot ?? current.snapshot;
    try { raw = await put(current.revision, sent); } catch (again) {
      throw reasonOf(again) === "REVISION_CONFLICT" ? changedElsewhere() : again;
    }
  }
  learnLabels([raw]);
  void reloadFolders();
  return readBookmark(raw) ?? { ...raw, snapshot: sent, folderIds: raw.folderIds ?? [] };
}

/**
 * Removes a saved story and returns what it was, for Undo; null when it was not saved, or when it
 * was a record this applet cannot read, which Undo could not save again.
 */
export function removeStory(itemId: string): Promise<Bookmark | null> {
  markSaved(itemId, false);
  return writingId(itemId, () => deleteSaved(itemId));
}

async function deleteSaved(itemId: string): Promise<Bookmark | null> {
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = await getRaw(itemId);
      if (!current) { void reloadFolders(); return null; }
      try {
        await request(`/bookmarks/${encodeURIComponent(itemId)}?revision=${current.revision}`, "DELETE");
        void reloadFolders();
        return readBookmark(current);
      } catch (error) {
        if (reasonOf(error) !== "REVISION_CONFLICT") throw error;
      }
    }
    throw changedElsewhere();
  } catch (error) {
    markSaved(itemId, true);
    throw error;
  }
}

/** Saves a removed story again where it was: its time, its folders that still exist and its note. */
export function restoreStory(removed: Bookmark): Promise<Bookmark> {
  const folderIds = removed.folderIds.filter(id => state.folders.some(folder => folder.id === id));
  return saveStory(removed.snapshot, { folderIds, note: removed.note, savedAtMs: removed.savedAtMs });
}

export async function createFolder(raw: string): Promise<Folder> {
  const name = folderName(raw);
  if (state.folders.some(folder => folder.name.toLowerCase() === name.toLowerCase())) {
    throw new HackletError("CONFLICT", "A folder with this name already exists.");
  }
  try {
    const folder = await request<Folder>("/folders", "POST", { id: crypto.randomUUID(), name });
    set({ folders: [...state.folders.filter(entry => entry.id !== folder.id), folder] });
    return folder;
  } catch (error) {
    void load();
    throw reasonOf(error) === "FOLDER_NAME_TAKEN" ? new HackletError("CONFLICT", "A folder with this name already exists.") : error;
  }
}

export async function renameFolder(folder: Folder, raw: string): Promise<void> {
  const name = folderName(raw);
  const previous = state.folders;
  set({ folders: previous.map(entry => entry.id === folder.id ? { ...entry, name } : entry) });
  try {
    const saved = await request<Folder>(`/folders/${encodeURIComponent(folder.id)}`, "PUT", { name, color: folder.color, revision: folder.revision });
    set({ folders: state.folders.map(entry => entry.id === saved.id ? { ...saved, count: entry.count } : entry) });
  } catch (error) {
    set({ folders: previous });
    void load();
    const reason = reasonOf(error);
    throw reason === "FOLDER_NAME_TAKEN" ? new HackletError("CONFLICT", "A folder with this name already exists.")
      : reason === "REVISION_CONFLICT" ? changedElsewhere() : error;
  }
}

/** Deletes a folder. Its stories stay saved; the ones in no other folder become Unfiled. */
export async function deleteFolder(folder: Folder): Promise<void> {
  const previous = state.folders;
  set({ folders: previous.filter(entry => entry.id !== folder.id) });
  try {
    await request(`/folders/${encodeURIComponent(folder.id)}?revision=${folder.revision}`, "DELETE");
    void reloadFolders();
  } catch (error) {
    set({ folders: previous });
    void load();
    throw reasonOf(error) === "REVISION_CONFLICT" ? changedElsewhere() : error;
  }
}
