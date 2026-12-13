import { useEffect, useState } from "react";
import { useHacklet, useRouter, useStore } from "hacklet/sdk/react";
import { ORIGIN, safeUrl, TITLE_LIMIT } from "../model";
import { sendPost, type PostOutcome } from "../data/actions";
import { CONTEXT } from "../data/index";
import { InlineError } from "../components/states";
import { GrowingTextarea } from "../components/ui";
import { useBusy } from "../ui/feedback";
import { PageScroller, ScreenHead, useOpenUrl } from "../ui/frame";
import { Notice, WebsiteCue } from "../ui/states";
import { useData } from "../ui/data";

type Sent = "accepted" | Extract<PostOutcome, { kind: "unknown" }> | null;

/**
 * HN's login page for Post. It replaces the page the context showed and returns to it, so HN never
 * lands on its submit form as a routed page; the shell then opens the Post tab again.
 */
function signInFrom(url: string | undefined) {
  let path = "news";
  try {
    const shown = new URL(url ?? "");
    const kept = shown.origin === ORIGIN && !["/submit", "/r", "/login"].includes(shown.pathname);
    if (kept) path = (shown.pathname + shown.search).slice(1);
  } catch { /* HN's front page */ }
  return `${ORIGIN}/login?goto=${encodeURIComponent(path)}`;
}

/**
 * The Post tab, an applet screen. The draft lives in the applet (`data.draft`), so typing never
 * waits for HN's page. Sending opens HN's submit form in the context, fills HN's own fields and
 * posts HN's own form (`sendPost`), so HN decides the outcome and its tokens stay in the page.
 */
export function PostScreen() {
  const epoch = useStore(useData().epoch);
  return <PostForm key={epoch} />;
}

function PostForm() {
  const hacklet = useHacklet();
  const data = useData();
  const draft = useStore(data.draft);
  const session = useStore(data.session).value;
  const { navigate, setLeaveGuard } = useRouter();
  const open = useOpenUrl();
  const [busy, run] = useBusy();
  const [handoff, setHandoff] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [needsAccount, setNeedsAccount] = useState(false);
  const [sent, setSent] = useState<Sent>(null);
  const { title, url, text } = draft;
  const dirty = sent === null && (title.trim() !== "" || url.trim() !== "" || text.trim() !== "");
  // The draft outlives the screen, so leaving only asks while a post is on its way.
  // A new sign-in clears HN's earlier request for the account.
  useEffect(() => { if (session) setNeedsAccount(false); }, [session]);
  useEffect(() => setLeaveGuard(busy ? "Leave while the post is sending?" : null), [busy, setLeaveGuard]);

  const urlProblem = url.trim() && !safeUrl(url.trim()) ? "Enter a web address that starts with http or https." : null;
  const ready = title.trim() !== "" && title.trim().length <= TITLE_LIMIT && !urlProblem && !busy;

  const post = () => void run(async () => {
    setHandoff(false);
    setProblem(null);
    setRefused(null);
    setNeedsAccount(false);
    const epoch = data.epoch.getSnapshot();
    const outcome: PostOutcome = await sendPost(hacklet, data, draft);
    if (epoch !== data.epoch.getSnapshot()) return;
    switch (outcome.kind) {
      case "accepted":
        if (data.draft.getSnapshot() === draft && data.draft.clear()) {
          void outcome.consume().catch(() => {});
        } else {
          setProblem("Submitted. The draft could not be cleared. Check Hacker News before posting again.");
        }
        setSent("accepted");
        break;
      case "unverified":
        setHandoff(true);
        setProblem("The form doesn’t show your account. Your draft is here. Check the account and post on Hacker News.");
        break;
      case "unknown": setSent(outcome); break;
      case "rejected":
        if (outcome.error) setRefused(outcome.error);
        else setProblem("Hacker News didn't take the post. Check the form and try again.");
        break;
      // HN asked for the account, whatever the kept session says: the draft stays for after sign-in.
      case "signed-out": setNeedsAccount(true); break;
      default: setProblem("Couldn't reach Hacker News's form. Try again.");
    }
  });

  const signIn = () => {
    data.afterSignIn.screen = "post";
    data.afterSignIn.seen = false;
    navigate({ url: signInFrom(hacklet.context(CONTEXT).state.url), context: CONTEXT, mode: "replace" });
  };
  const reset = () => {
    if (!data.draft.clear()) { setProblem("Couldn’t clear the saved draft."); return; }
    setProblem(null);
    setSent(null);
  };
  const head = <ScreenHead title="Post" />;

  if (sent) return <>
    {head}
    <div className="screen">
      <Notice title={sent === "accepted" ? "Submitted to Hacker News" : "Check Hacker News"} role="status">
        <p>{sent === "accepted"
          ? "New posts appear under New. Hacker News may point you to an existing discussion of the same link."
          : "Check Hacker News before submitting again. Your draft is kept."}</p>
        {problem && <InlineError>{problem}</InlineError>}
        <div className="row-buttons">
          <button type="button" className="button" onClick={() => open(`${ORIGIN}/newest`)}>See New</button>
          {sent === "accepted"
            ? <button type="button" className="button secondary" onClick={reset}>Post another</button>
            : <button type="button" className="button secondary" onClick={() => void run(async () => {
              try {
                await sent.acknowledge?.();
                setSent(null);
              } catch { setProblem("Couldn’t update this submission. Check the account and try again."); }
            })}>I checked, edit draft</button>}
        </div>
      </Notice>
    </div>
  </>;

  if (session === null) return <>{head}<p role="status">Checking your Hacker News account…</p></>;
  const signedOut = session === false || needsAccount;
  return <>
    {head}
    <PageScroller busy={false} pull={false}>
      <form className="form" onSubmit={event => { event.preventDefault(); if (ready && !signedOut) post(); }}>
        {/* Signed out the form stays open for drafting; the one button at its end signs in. */}
        {signedOut && <p className="status">Hacker News takes posts from signed-in accounts. Guest drafts stay here when you sign out. Each account has its own draft.</p>}
        {refused && <InlineError>{refused}</InlineError>}
        <label>Title
          <input value={title} maxLength={TITLE_LIMIT} required autoCapitalize="sentences" enterKeyHint="next"
            onChange={event => data.draft.set({ title: event.target.value })} />
          <span className="meta counter">{title.trim().length} of {TITLE_LIMIT}</span>
        </label>
        <label>URL
          <input type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next"
            placeholder="https://" value={url} aria-invalid={urlProblem !== null} onChange={event => data.draft.set({ url: event.target.value })} />
          {urlProblem && <span className="field-error">{urlProblem}</span>}
        </label>
        <label>Text
          <GrowingTextarea rows={6} value={text} autoCapitalize="sentences" onChange={event => data.draft.set({ text: event.target.value })} />
        </label>
        <p className="meta">Leave the URL blank to ask a question. With a URL, the text appears as the first comment.</p>
        {problem && <InlineError>{problem}</InlineError>}
        {handoff && <button type="button" className="button" onClick={() => void run(async () => {
          const page = hacklet.context(CONTEXT);
          await page.navigate(ORIGIN + "/submit");
          await page.wait({ url: { pattern: "/submit" } }, 15000);
          hacklet.website.show(CONTEXT);
        })}>Open Hacker News form <WebsiteCue /></button>}
        <div className="form-actions">
          {signedOut ? <button type="button" className="button" onClick={signIn}>Sign in to post <WebsiteCue /></button>
            : <button type="submit" className="button" disabled={!ready} aria-busy={busy}>
              {busy ? <><span className="spinner" aria-hidden="true" /> Posting…</> : "Post"}
            </button>}
          {dirty && !busy && <button type="button" className="text-button" onClick={reset}>Discard draft</button>}
          <button type="button" className="text-button" onClick={() => open(`${ORIGIN}/newsguidelines.html`)}>Read the guidelines</button>
        </div>
      </form>
    </PageScroller>
  </>;
}
