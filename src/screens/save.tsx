import { useEffect, useMemo, useState } from "react";
import { useRouter, useScreen } from "@nirvanacp/sdk/react";
import {
  createFolder, getBookmark, libraryMessage, NOTE_LIMIT, readSnapshot, removeStory, restoreStory, saveStory,
  updateStory, useLibrary, type Bookmark,
} from "../library";
import { InlineError } from "../components/states";
import { GrowingTextarea } from "../components/ui";
import { useBusy, useToast } from "../ui/feedback";
import { PageScroller, ScreenHead } from "../ui/frame";
import { Icon } from "../ui/icons";
import { ChoicesSkeleton } from "../ui/skeletons";
import { Notice } from "../ui/states";

const sameSet = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every(id => b.includes(id));

/** Saves a story into folders with a note, edits a saved one, or removes it. Back closes it. */
export function SaveScreen() {
  const { back } = useRouter();
  // The screen's own params, also while it leaves.
  const screen = useScreen();
  const library = useLibrary();
  const snapshot = useMemo(() => {
    try { return readSnapshot(JSON.parse(screen?.params.snapshot ?? "")); } catch { return null; }
  }, [screen?.params.snapshot]);
  const fromPage = screen?.params.fresh === "1";
  // undefined while reading, null when the story is not saved.
  const [previous, setPrevious] = useState<Bookmark | null | undefined>(undefined);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [readFailed, setReadFailed] = useState(false);
  const [reads, setReads] = useState(0);
  const [busy, run] = useBusy();
  const [action, setAction] = useState<"save" | "remove" | "create" | null>(null);
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [refresh, setRefresh] = useState(false);
  const { show } = useToast();

  useEffect(() => {
    if (!snapshot) return;
    let active = true;
    getBookmark(snapshot.itemId).then(bookmark => {
      if (!active) return;
      setPrevious(bookmark);
      setSelected(bookmark?.folderIds ?? []);
      setNote(bookmark?.note ?? "");
      setReadFailed(false);
    }, error => {
      if (!active) return;
      setMessage(libraryMessage(error));
      setReadFailed(true);
    });
    return () => { active = false; };
  }, [snapshot, reads]);

  if (!snapshot) return <>
    <ScreenHead eyebrow="Saved stories" title="Save story" />
    <div className="screen"><Notice title="Can't save this story" role="alert"><p>The story details are missing.</p></Notice></div>
  </>;
  const folders = library.folders;
  const loading = (previous === undefined && !readFailed) || (library.status !== "ready" && library.status !== "error");
  const blocked = busy || loading || readFailed;
  const noteLength = [...note].length;
  const tooLong = noteLength > NOTE_LIMIT;

  /** Undo saves the story again with its old time, its folders that still exist and its note. */
  const undoRemove = (removed: Bookmark) => {
    restoreStory(removed).then(
      () => show({ text: "Story restored" }),
      error => show({ text: `Couldn't restore the story. ${libraryMessage(error)}` }),
    );
  };

  const perform = (remove: boolean) => void run(async () => {
    if (previous === undefined) return;
    setAction(remove ? "remove" : "save");
    setMessage("");
    try {
      const folderIds = selected.filter(id => folders.some(folder => folder.id === id));
      if (remove && previous) {
        const removed = await removeStory(previous.itemId);
        if (removed) show({ text: "Removed from Saved", action: { label: "Undo", run: () => undoRemove(removed) } });
      } else if (!previous) {
        await saveStory(snapshot, { folderIds, note: note.trim() });
        show({ text: "Saved" });
      } else {
        const changed = !sameSet(folderIds, previous.folderIds) || note.trim() !== previous.note || (refresh && fromPage);
        if (changed) await updateStory(previous, { folderIds, note: note.trim(), snapshot: refresh && fromPage ? snapshot : undefined });
        show({ text: changed ? "Changes saved" : "No changes" });
      }
      back();
    } catch (error) {
      setMessage(libraryMessage(error));
      try {
        const current = await getBookmark(snapshot.itemId);
        setPrevious(current);
      } catch {
        setReadFailed(true);
        setMessage("The current record could not be reloaded. Reload it before retrying.");
      }
    } finally {
      setAction(null);
    }
  });

  const addFolder = () => void run(async () => {
    setAction("create");
    setMessage("");
    try {
      const folder = await createFolder(name);
      setSelected(ids => [...new Set([...ids, folder.id])]);
      setName("");
    } catch (error) {
      setMessage(libraryMessage(error));
    } finally {
      setAction(null);
    }
  });

  const spinner = <span className="spinner" aria-hidden="true" />;
  const title = previous?.snapshot.title ?? snapshot.title;
  // No pull to refresh: the screen holds a selection that a reread must not replace.
  return <>
    <ScreenHead eyebrow="Saved stories" title={previous ? "Edit saved story" : "Save story"} />
    <PageScroller busy={false} pull={false}>
      <section className="card save-story">
        <p className="story-title">{title}</p>
        <p className="meta">{snapshot.submitter ? `By ${snapshot.submitter} · ` : ""}HN item {snapshot.itemId}</p>
        <p className="meta">Saved in Genesis, separate from your HN favorites.</p>
      </section>
      {loading && <ChoicesSkeleton />}
      {!loading && !readFailed && <>
        <fieldset className="choices" disabled={blocked}>
          <legend>Folders</legend>
          {folders.length === 0 && <p className="meta">No folders yet. Saving without one keeps the story in Unfiled.</p>}
          {folders.map(folder => <label key={folder.id} className="choice">
            <input type="checkbox" checked={selected.includes(folder.id)} onChange={event => {
              const id = folder.id;
              setSelected(ids => event.target.checked ? [...ids, id] : ids.filter(entry => entry !== id));
            }} />
            <span className="box" aria-hidden="true"><Icon name="check" /></span>
            <span className="choice-label">{folder.name}</span>
          </label>)}
          <form className="field-row" onSubmit={event => { event.preventDefault(); if (name.trim()) addFolder(); }}>
            <label className="grow"><span className="visually-hidden">New folder name</span>
              <input placeholder="New folder" value={name} maxLength={120} enterKeyHint="done" autoCapitalize="sentences" onChange={event => setName(event.target.value)} />
            </label>
            <button type="submit" className="button secondary" disabled={!name.trim()} aria-busy={action === "create"}>
              {action === "create" ? <>{spinner} Creating…</> : "Create"}
            </button>
          </form>
          <p className="meta">A new folder is kept even if you leave without saving.</p>
        </fieldset>
        <label className="note-field">
          <span className="note-label">Note</span>
          <GrowingTextarea rows={3} value={note} disabled={blocked} placeholder="Only you see this" enterKeyHint="done"
            aria-invalid={tooLong} onChange={event => setNote(event.target.value)} />
          <span className={`meta counter${tooLong ? " over" : ""}`} aria-live="polite">{noteLength} / {NOTE_LIMIT}</span>
        </label>
      </>}
      {previous && fromPage && <label className="choice">
        <input type="checkbox" checked={refresh} disabled={busy} onChange={event => setRefresh(event.target.checked)} />
        <span className="box" aria-hidden="true"><Icon name="check" /></span>
        <span className="choice-label">Update the title and link from Hacker News</span>
      </label>}
      {message && (readFailed ? <InlineError>{message}</InlineError> : <p role="status" className="status">{message}</p>)}
      {readFailed && <div className="row-buttons">
        <button type="button" className="button secondary" disabled={busy} onClick={() => { setMessage(""); setReads(value => value + 1); }}>Reload saved state</button>
      </div>}
      <div className="actions">
        <button type="button" className="button" disabled={blocked || tooLong} aria-busy={action === "save"} onClick={() => perform(false)}>
          {action === "save" ? <>{spinner} Saving…</> : previous ? "Save changes" : "Save"}
        </button>
        <button type="button" className="button secondary" disabled={busy} onClick={back}>Cancel</button>
        {previous && <button type="button" className="text-button danger-text" disabled={blocked} aria-busy={action === "remove"} onClick={() => perform(true)}>
          {action === "remove" ? <>{spinner} Removing…</> : "Remove"}
        </button>}
      </div>
    </PageScroller>
  </>;
}
