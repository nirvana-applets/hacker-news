import { useState } from "react";
import { createFolder, deleteFolder, libraryMessage, renameFolder, useLibrary, type Folder } from "../library";
import { InlineError } from "../components/states";
import { RetryButton, useBusy, useToast } from "../ui/feedback";
import { PageScroller, RefreshButton, ScreenHead } from "../ui/frame";
import { CategoriesSkeleton } from "../ui/skeletons";
import { Notice, useSawLoading } from "../ui/states";

/** Creates, renames and deletes Saved folders. Opened from Saved; Back closes it. */
export function CategoriesScreen() {
  const library = useLibrary();
  const [refreshing, runRefresh] = useBusy();
  const ready = library.status === "ready";
  const fadeIn = useSawLoading(!ready && library.status !== "error");
  const head = <ScreenHead eyebrow="Saved stories" title="Folders"
    actions={<RefreshButton busy={refreshing} onRefresh={() => void runRefresh(() => library.retry())} />} />;
  if (!ready && library.status === "error") return <>
    {head}
    <div className="screen">
      <Notice title="Couldn't load folders" role="alert">
        <p>{libraryMessage(library.error)}</p>
        <div className="row-buttons"><RetryButton error={library.error} onRetry={() => void library.retry()} /></div>
      </Notice>
    </div>
  </>;
  if (!ready) return <>{head}<CategoriesSkeleton /></>;
  // No pull to refresh: a reread would replace names being typed.
  return <>
    {head}
    <PageScroller busy={refreshing} pull={false}>
      <div className={fadeIn ? "reveal" : undefined}><FolderManager folders={library.folders} /></div>
    </PageScroller>
  </>;
}

function FolderManager({ folders }: { folders: Folder[] }) {
  const { show } = useToast();
  const [name, setName] = useState("");
  const [busy, run] = useBusy();
  const [problem, setProblem] = useState("");
  const perform = (operation: () => Promise<unknown>, done: string) => void run(async () => {
    setProblem("");
    try {
      await operation();
      show({ text: done });
    } catch (error) {
      setProblem(`${libraryMessage(error)} The list has been reread; review it before retrying.`);
    }
  });
  return <section className="manager" aria-busy={busy} aria-label="Manage folders">
    <p className="meta">Changes save immediately. Deleting a folder keeps its stories in Saved.</p>
    {problem && <InlineError>{problem}</InlineError>}
    <form className="field-row" onSubmit={event => {
      event.preventDefault();
      if (name.trim()) perform(async () => { await createFolder(name); setName(""); }, "Folder created");
    }}>
      <label className="grow"><span className="visually-hidden">New folder name</span>
        <input placeholder="New folder" value={name} disabled={busy} enterKeyHint="done" autoCapitalize="sentences"
          onChange={event => setName(event.target.value)} />
      </label>
      <button type="submit" className="button" disabled={busy || !name.trim()}>Create</button>
    </form>
    <p className="meta">{folders.length} of 200 folders</p>
    {folders.length === 0 && <p className="meta empty-line">No folders yet. Saved stories stay in Unfiled until you add one.</p>}
    {folders.map(folder => <FolderRow key={folder.id} folder={folder} busy={busy}
      rename={value => perform(() => renameFolder(folder, value), "Folder renamed")}
      remove={() => perform(() => deleteFolder(folder), `Deleted “${folder.name}”`)} />)}
  </section>;
}

function FolderRow({ folder, busy, rename, remove }: {
  folder: Folder; busy: boolean; rename(value: string): void; remove(): void;
}) {
  const [name, setName] = useState(folder.name);
  // A new name from the store replaces the field's text; a new count or revision keeps the row
  // and whatever is being typed, where a key on the revision remounted the row on every save.
  const [stored, setStored] = useState(folder.name);
  if (stored !== folder.name) {
    setStored(folder.name);
    setName(folder.name);
  }
  const [confirming, setConfirming] = useState(false);
  const changed = name.trim() !== "" && name !== folder.name;
  return <div className="category">
    <form className="field-row" onSubmit={event => { event.preventDefault(); if (changed) rename(name); }}>
      <label className="grow"><span className="visually-hidden">Rename {folder.name}</span>
        <input value={name} disabled={busy} enterKeyHint="done" autoCapitalize="sentences" onChange={event => setName(event.target.value)} />
      </label>
      <span className="meta count" aria-label={`${folder.count} stories`}>{folder.count}</span>
      {changed
        ? <button type="submit" className="button secondary" disabled={busy}>Rename</button>
        : <button type="button" className="text-button danger-text" disabled={busy} onClick={() => setConfirming(true)}>Delete</button>}
    </form>
    {confirming && <div className="confirm" role="group" aria-label={`Delete ${folder.name}`}>
      <p>Delete folder? Its stories stay in Saved.</p>
      <div className="row-buttons">
        <button type="button" className="button danger" disabled={busy} onClick={remove}>Delete folder</button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => setConfirming(false)}>Keep folder</button>
      </div>
    </div>}
  </div>;
}
