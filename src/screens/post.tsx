import { useEffect, useState } from "react";
import { useGenesis, useRouter, useStore } from "@nirvanacp/sdk/react";
import { ORIGIN, safeUrl, TITLE_LIMIT, type SubmitForm } from "../model";
import { sendPost, type PostOutcome } from "../data/actions";
import { InlineError } from "../components/states";
import { FEEDS } from "../shared/feeds";
import { useBusy } from "../ui/feedback";
import { PageScroller, ScreenHead, useOpenUrl } from "../ui/frame";
import { Notice } from "../ui/states";
import { useData, useFeed } from "../ui/data";

type Sent = "accepted" | "unknown" | null;

/**
 * The Post tab, an applet screen. The draft lives in the applet (`data.draft`), so typing never
 * waits for HN's page. Sending opens HN's submit form in the context, fills HN's own fields and
 * posts HN's own form (`sendPost`), so HN decides the outcome and its tokens stay in the page.
 */
export function PostScreen() {
  const genesis = useGenesis();
  const data = useData();
  const draft = useStore(data.draft);
  const session = useStore(data.session).value;
  const { navigate, setLeaveGuard } = useRouter();
  const open = useOpenUrl();
  const [busy, run] = useBusy();
  const [problem, setProblem] = useState<string | null>(null);
  const [rejectedKey, setRejectedKey] = useState<string | null>(null);
  const [needsAccount, setNeedsAccount] = useState(false);
  const [sent, setSent] = useState<Sent>(null);
  // HN's form again after a refused post carries HN's message.
  const refused = useFeed<never, SubmitForm>(FEEDS.form, rejectedKey).value;
  const { title, url, text } = draft;
  const dirty = sent === null && (title.trim() !== "" || url.trim() !== "" || text.trim() !== "");
  // The draft outlives the screen, so leaving only asks while a post is on its way.
  useEffect(() => setLeaveGuard(busy ? "Leave while the post is sending?" : null), [busy, setLeaveGuard]);

  const urlProblem = url.trim() && !safeUrl(url.trim()) ? "Enter a web address that starts with http or https." : null;
  const ready = title.trim() !== "" && title.trim().length <= TITLE_LIMIT && !urlProblem && !busy;

  const post = () => void run(async () => {
    setProblem(null);
    setRejectedKey(null);
    setNeedsAccount(false);
    const outcome: PostOutcome = await sendPost(genesis, draft);
    switch (outcome.kind) {
      case "accepted": data.draft.clear(); setSent("accepted"); break;
      case "unknown": setSent("unknown"); break;
      case "rejected":
        setRejectedKey(outcome.key);
        if (!outcome.key) setProblem("Hacker News didn't take the post. Check the form and try again.");
        break;
      case "no-form": setNeedsAccount(true); break;
      default: setProblem("Couldn't reach Hacker News's form. Try again.");
    }
  });

  const signIn = () => navigate({ url: `${ORIGIN}/login?goto=submit`, context: "primary" });
  const reset = () => { data.draft.clear(); setSent(null); };
  const head = <ScreenHead title="Post" />;

  if (sent) return <>
    {head}
    <div className="screen">
      <Notice title={sent === "accepted" ? "Submitted to Hacker News" : "Check Hacker News"} role="status">
        <p>{sent === "accepted"
          ? "New posts appear under New. Hacker News may point you to an existing discussion of the same link."
          : "Hacker News went to another page, so the app can't tell whether the post went through. Your draft is kept."}</p>
        <div className="row-buttons">
          <button type="button" className="button" onClick={() => open(`${ORIGIN}/newest`)}>See New</button>
          <button type="button" className="button secondary" onClick={reset}>Post another</button>
        </div>
      </Notice>
    </div>
  </>;

  const signedOut = session === false || (needsAccount && !session);
  return <>
    {head}
    <PageScroller busy={false} pull={false}>
      <form className="form" onSubmit={event => { event.preventDefault(); if (ready) post(); }}>
        {signedOut && <Notice title="Sign in to post">
          <p>Hacker News takes posts from signed-in accounts. Your draft stays here while you sign in.</p>
          <div className="row-buttons"><button type="button" className="button" onClick={signIn}>Sign in</button></div>
        </Notice>}
        {refused?.error && <InlineError>{refused.error}</InlineError>}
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
          <textarea rows={6} value={text} autoCapitalize="sentences" onChange={event => data.draft.set({ text: event.target.value })} />
        </label>
        <p className="meta">Leave the URL blank to ask a question. With a URL, the text appears as the first comment.</p>
        {problem && <InlineError>{problem}</InlineError>}
        <div className="form-actions">
          <button type="submit" className="button" disabled={!ready || signedOut} aria-busy={busy}>
            {busy ? <><span className="spinner" aria-hidden="true" /> Posting…</> : "Post"}
          </button>
          {dirty && !busy && <button type="button" className="text-button" onClick={reset}>Discard draft</button>}
          <button type="button" className="text-button" onClick={() => open(`${ORIGIN}/newsguidelines.html`)}>Read the guidelines</button>
        </div>
      </form>
    </PageScroller>
  </>;
}
