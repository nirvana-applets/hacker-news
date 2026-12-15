import { useLayoutEffect, useRef, useState } from "react";
import { useHacklet, useRouter, useScreen, useScreenActive, useStore } from "hacklet/sdk/react";
import { itemIdOf, itemUrl, ORIGIN, validItemId } from "../model";
import { CONTEXT } from "../data/index";
import { useData } from "../ui/data";
import { useBusy } from "../ui/feedback";
import { Notice, WebsiteCue } from "../ui/states";
import { shortAge, copyLink } from "../components/storyActions";
import { InlineError } from "../components/states";
import { Icon } from "../ui/icons";

export function ReplyScreen() {
  const { params } = useScreen()!;
  const owner = useStore(useData().session).value;
  if (!owner || owner.name !== params.owner || !validItemId(params.parent)) {
    return <Notice title="Check your account"><p>Return to the discussion and open Reply again.</p></Notice>;
  }
  return <ReplyEditor key={params.owner + ":" + params.parent} params={params} />;
}

function ReplyEditor({ params }: { params: Record<string, string> }) {
  const { parent, owner, title, author, quote, age, op } = params;
  const key = "hn.reply." + encodeURIComponent(owner) + "." + parent;
  const [text, setText] = useState(() => {
    try { return localStorage.getItem(key) ?? ""; } catch { return ""; }
  });
  const [reviewed, setReviewed] = useState(() => {
    try { return !!text && localStorage.getItem(key + ".reviewed") === "1"; } catch { return false; }
  });
  const [saved, setSaved] = useState(true);
  const [problem, setProblem] = useState("");
  const [busy, run] = useBusy();
  const { back, viewWebsite, navigate } = useRouter();
  const data = useData();
  const hacklet = useHacklet();
  const editor = useRef<HTMLTextAreaElement>(null);
  const active = useScreenActive();
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = active;
    return () => { live.current = false; };
  }, [active]);

  const update = (value: string) => {
    setText(value);
    setReviewed(false);
    try {
      localStorage.removeItem(key + ".reviewed");
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      setSaved(true);
    } catch { setSaved(false); }
  };

  const format = (prefix: string, suffix = "") => {
    if (reviewed) return;
    const el = editor.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const selected = text.slice(start, end);
    const value = text.slice(0, start) + prefix + selected + suffix + text.slice(end);
    if (value.length > el.maxLength) return;
    update(value);
    el.focus();
    requestAnimationFrame(() => el.setSelectionRange(start + prefix.length, end + prefix.length));
  };

  // Only HN submits. Leave the local draft intact because its editor may still reject the reply.
  const review = () => void run(async () => {
    const epoch = data.epoch.getSnapshot();
    const same = () => {
      const session = data.session.getSnapshot();
      return live.current && epoch === data.epoch.getSnapshot() && session.status === "ready" &&
        !!session.value && session.value.name === owner;
    };
    setProblem("");
    try {
      if (!same()) throw new Error();
      const page = hacklet.context(CONTEXT);
      if (itemIdOf(page.state.url) !== parent) {
        await page.navigate(itemUrl(parent));
        await page.wait({ read: { reader: "ready.item" }, url: { pattern: "/item" } }, 15000);
      }
      if (!same() || itemIdOf(page.state.url) !== parent) throw new Error();
      const result = await page.invoke("prepareReply", { parent, account: owner, text });
      if (result.outcome !== "observed" || !same()) throw new Error();
      await page.invoke("showCommentForm");
      if (!same() || itemIdOf(page.state.url) !== parent) throw new Error();
      setReviewed(true);
      try { localStorage.setItem(key + ".reviewed", "1"); } catch { setSaved(false); }
      viewWebsite(CONTEXT);
    } catch {
      if (live.current) setProblem("Couldn’t fill a verified reply form. Copy your draft and check the account on Hacker News.");
    }
  });

  return <>
    <header className="reply-head">
      <button type="button" onClick={() => back()}>Cancel</button>
      <h1>Reply</h1>
      <button type="button" className="button" disabled={busy || reviewed || !text.trim()} aria-busy={busy} onClick={review}>
        {busy ? "Opening…" : <>Review <WebsiteCue /></>}
      </button>
    </header>
    <div className="screen reply-form">
      <section className="reply-quote">
        Replying to <b>{author || "discussion"}</b> {op && <span className="reply-tag op">OP</span>} {shortAge(age)}
        {quote && <p>{quote}</p>}
        {title && <div>on {title}</div>}
      </section>
      {reviewed && <aside className="confirm">
        <p>This draft was opened on Hacker News. Check whether it was posted before using it again.</p>
        <div className="row-buttons">
          <button className="button secondary" type="button" onClick={() => update("")}>Clear draft</button>
          <button className="button secondary" type="button" onClick={() => update(text)}>Keep editing</button>
        </div>
      </aside>}
      <textarea readOnly={reviewed} autoFocus aria-label="Reply text" placeholder="Write your reply…" value={text} disabled={busy}
        maxLength={10000} ref={editor} onChange={event => update(event.target.value)} />
      {problem && <InlineError>{problem}
        <button className="text-button" type="button" onClick={async () => {
          if (!await copyLink(text)) { setProblem("Select and copy the draft manually."); return; }
          if (!live.current) return;
          // HN offers its dedicated reply page only for comments.
          if (quote) navigate({ url: ORIGIN + "/reply?id=" + parent + "&goto=" + encodeURIComponent("item?id=" + parent), context: CONTEXT });
          else {
            if (itemIdOf(hacklet.context(CONTEXT).state.url) !== parent) navigate({ url: itemUrl(parent), context: CONTEXT });
            viewWebsite(CONTEXT);
          }
        }}>Copy and open on HN <WebsiteCue /></button>
      </InlineError>}
      <aside className="reply-help"><h2>HN formatting</h2>
        <code>*text*</code> for italics · blank line between paragraphs<br />
        Indent 2 spaces for code · URLs become links<br />
        Review and submit on Hacker News.
      </aside>
    </div>
    <footer className="reply-tools">
      <button type="button" disabled={busy} aria-label="Italic" onClick={() => format("*", "*")}><i>I</i></button>
      <button type="button" disabled={busy} aria-label="Code block" onClick={() => format("\n\n  ")}>&lt; &gt;</button>
      <button type="button" disabled={busy} aria-label="Link" onClick={() => format("https://")}>
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 7l2-2a5 5 0 0 1 7 7l-2 2M14 17l-2 2a5 5 0 0 1-7-7l2-2M8 16l8-8"/></svg>
      </button>
      <button type="button" disabled={busy} aria-label="New paragraph" onClick={() => format("\n\n")}>¶</button>
      <span role="status">{!saved ? "Draft not saved" : text ? "Draft saved" : ""}</span>
      <button type="button" aria-label="Hide keyboard" onClick={() => editor.current?.blur()}><Icon name="chevron" /></button>
    </footer>
  </>;
}
