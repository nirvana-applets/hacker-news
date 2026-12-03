/**
 * Saved stories and their folders, kept by the shared `bookmarks` servelet under the namespace `hn`.
 * One module store holds the folders, the counts and the saved ids, so every screen reads the same
 * state and a save shows on every row in the same frame. Lists of saved stories are read page by
 * page from the servelet, which also searches them.
 */
import { useEffect, useSyncExternalStore } from "react";
import { GenesisError, serviceMessage } from "@nirvanacp/sdk";
import { useAppResume, useGenesis, type Genesis } from "@nirvanacp/sdk/react";
import { itemUrl, validItemId, type Story } from "./model";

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
export type LibraryError = GenesisError & { reason?: string };

function failure(status: number, body: unknown): LibraryError {
  const detail = (body as ErrorBody | null)?.error;
  const code = status === 409 ? "CONFLICT" : status === 404 ? "NOT_FOUND" : status === 400 ? "INVALID_ARGUMENT" : "SERVICE_FAILURE";
  const error = new GenesisError(code, detail?.message ?? "The bookmark store refused the request.") as LibraryError;
  error.reason = detail?.code;
  return error;
}

let session: Genesis | null = null;

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (!session) throw new GenesisError("SERVICE_FAILURE", "The library is not ready yet.");
  const response = await session.services.request<T>(SERVICE, BASE + path, body === undefined ? { method } : { method, body });
  if (response.status < 200 || response.status >= 300) throw failure(response.status, response.body);
  return response.body;
}

const reasonOf = (error: unknown) => (error as LibraryError | null)?.reason;
const changedElsewhere = () => new GenesisError("CONFLICT", "This changed elsewhere. Try again.");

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

/** The article's host as HN shows it, without `www.`. */
export function domainOf(url: string | null) {
  if (!url) return null;
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return null; }
}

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

function readBookmark(raw: Omit<Bookmark, "snapshot"> & { snapshot: unknown }): Bookmark | null {
  const snapshot = readSnapshot(raw.snapshot);
  return snapshot ? { ...raw, snapshot, folderIds: raw.folderIds ?? [] } : null;
}

/** Trims a folder name to the form the servelet keeps, or throws a message for the user. */
export function folderName(raw: string): string {
  const name = raw.trim().replace(/\s+/gu, " ");
  if (!name || [...name].length > NAME_LIMIT) throw new GenesisError("INVALID_ARGUMENT", "Use a folder name of 1 to 80 characters.");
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

const cachedIds = readSavedIds();
let state: LibraryState = { status: "idle", error: null, folders: [], counts: { all: 0, unfiled: 0 }, savedIds: cachedIds ?? new Set(), version: 0 };
const listeners = new Set<() => void>();

function set(change: Partial<LibraryState>, bump = true) {
  if (change.savedIds && change.savedIds !== state.savedIds) writeSavedIds(change.savedIds);
  state = { ...state, ...change, version: bump ? state.version + 1 : state.version };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

interface LibraryBody { folders: Folder[]; counts: Counts }

let loading: Promise<void> | null = null;
let ensured = false;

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
    const ids = new Set<string>();
    let after: string | null = null;
    do {
      const page: { itemIds: string[]; next: string | null } =
        await request(`/bookmark-ids?limit=2000${after ? `&after=${encodeURIComponent(after)}` : ""}`);
      for (const id of page.itemIds) ids.add(id);
      after = page.next;
    } while (after);
    set({ status: "ready", error: null, folders: library.folders, counts: library.counts, savedIds: ids });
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
  set({ savedIds: ids });
}

// ---- Hook -----------------------------------------------------------------------------------

export interface Library extends LibraryState {
  isSaved(itemId: string): boolean;
  retry(): Promise<void>;
}

/** The library store; the first use reads it, and each return to the app reads it again. */
export function useLibrary(): Library {
  const genesis = useGenesis();
  session = genesis;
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
  session = useGenesis();
  useEffect(() => {
    if (state.status === "idle" && !cachedIds) void load();
  }, []);
  return useSyncExternalStore(subscribe, () => state.savedIds.has(itemId));
}

/** A sentence for a library failure. */
export function libraryMessage(error: unknown): string {
  if ((error as { code?: string } | null)?.code === "CONFIGURATION_REQUIRED") {
    return "Saved stories need the bookmark store. Reinstall the applet, or connect it under Service connections in the Genesis menu.";
  }
  return serviceMessage(error);
}

// ---- Reads ----------------------------------------------------------------------------------

/** One saved story, or null when it is not saved. */
export async function getBookmark(itemId: string): Promise<Bookmark | null> {
  try {
    const bookmark = readBookmark(await request(`/bookmarks/${encodeURIComponent(itemId)}`));
    if (!bookmark) throw new GenesisError("SERVICE_FAILURE", "This saved story has an unsupported format. Its data has been preserved.");
    return bookmark;
  } catch (error) {
    if (reasonOf(error) === "BOOKMARK_NOT_FOUND") return null;
    throw error;
  }
}

export interface SavedPage { bookmarks: Bookmark[]; next: string | null }

/** One page of saved stories, newest first, in a folder and matching a search. */
export async function listSaved({ folder = "all", q = "", after = null, limit = 30 }: {
  folder?: FolderFilter; q?: string; after?: string | null; limit?: number;
}): Promise<SavedPage> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (folder !== "all") query.set("folder", folder);
  const text = q.trim();
  if (text) query.set("q", [...text].slice(0, 100).join(""));
  if (after) query.set("after", after);
  const page = await request<{ bookmarks: (Omit<Bookmark, "snapshot"> & { snapshot: unknown })[]; next: string | null }>(`/bookmarks?${query}`);
  return { bookmarks: page.bookmarks.flatMap(raw => readBookmark(raw) ?? []), next: page.next };
}

// ---- Writes ---------------------------------------------------------------------------------

/** Saves a story that is not saved yet. The row shows it saved at once and undoes that on failure. */
export async function saveStory(snapshot: StorySnapshot, options: { folderIds?: string[]; note?: string; savedAtMs?: number } = {}): Promise<Bookmark> {
  markSaved(snapshot.itemId, true);
  try {
    const raw = await request<Omit<Bookmark, "snapshot"> & { snapshot: unknown }>(`/bookmarks/${encodeURIComponent(snapshot.itemId)}`, "PUT", {
      url: snapshot.discussionUrl, snapshot, searchText: searchTextOf(snapshot),
      ...(options.note ? { note: options.note } : {}),
      ...(options.folderIds ? { folderIds: options.folderIds } : {}),
      ...(options.savedAtMs !== undefined ? { savedAtMs: options.savedAtMs } : {}),
      revision: null,
    });
    void reloadFolders();
    return readBookmark(raw)!;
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
    request<Omit<Bookmark, "snapshot"> & { snapshot: unknown }>(`/bookmarks/${encodeURIComponent(previous.itemId)}`, "PUT", {
      url: snapshot.discussionUrl, snapshot, searchText: searchTextOf(snapshot),
      note: change.note, folderIds: change.folderIds, revision,
    });
  let raw;
  try {
    raw = await put(previous.revision, change.snapshot ?? previous.snapshot);
  } catch (error) {
    if (reasonOf(error) !== "REVISION_CONFLICT") throw error;
    const current = await getBookmark(previous.itemId);
    if (!current) { markSaved(previous.itemId, false); throw changedElsewhere(); }
    try { raw = await put(current.revision, change.snapshot ?? current.snapshot); } catch (again) {
      throw reasonOf(again) === "REVISION_CONFLICT" ? changedElsewhere() : again;
    }
  }
  void reloadFolders();
  return readBookmark(raw)!;
}

/** Removes a saved story and returns what it was, for Undo. */
export async function removeStory(itemId: string): Promise<Bookmark | null> {
  markSaved(itemId, false);
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = await getBookmark(itemId);
      if (!current) { void reloadFolders(); return null; }
      try {
        await request(`/bookmarks/${encodeURIComponent(itemId)}?revision=${current.revision}`, "DELETE");
        void reloadFolders();
        return current;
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
    throw new GenesisError("CONFLICT", "A folder with this name already exists.");
  }
  try {
    const folder = await request<Folder>("/folders", "POST", { id: crypto.randomUUID(), name });
    set({ folders: [...state.folders.filter(entry => entry.id !== folder.id), folder] });
    return folder;
  } catch (error) {
    void load();
    throw reasonOf(error) === "FOLDER_NAME_TAKEN" ? new GenesisError("CONFLICT", "A folder with this name already exists.") : error;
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
    throw reason === "FOLDER_NAME_TAKEN" ? new GenesisError("CONFLICT", "A folder with this name already exists.")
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
