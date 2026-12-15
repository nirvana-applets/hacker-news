import { copyLink, shortAge, StorySheet, useShareLink, useStoryGestures } from "./storyActions";
import "./story.css";
import { useData } from "../ui/data";
import { memo, useState, type CSSProperties } from "react";
import { useHacklet, useCommand, useStore, useRouter, type PendingInput } from "hacklet/sdk/react";
import { snapshotOf, useIsSaved, useSavedLabel } from "../library";
import { itemUrl, ORIGIN, userUrl, type CommentEntry, type Story } from "../model";
import { useToast } from "../ui/feedback";
import { useOpenUrl } from "../ui/frame";
import { Icon } from "../ui/icons";
import { tap } from "../ui/press";
import { rememberStory } from "../data/known.ts";
import { WebsiteCue } from "../ui/states";
import { Link, loginUrl, Meta, RichText } from "./ui";

/** Whether `input` is a pending `invoke` of `command`. */
export const invoking = (input: PendingInput, command: string) => input.op === "invoke" && input.args.command === command;

interface VoteArgs { receipt: string; account: string; id: string; voted: boolean }

/** All visible copies of a story share one pending vote, including while the host grants it. */
export function useVote(id: string, voted: boolean) {
  const setVoted = useCommand<VoteArgs>("setVoted");
  const { show } = useToast();
  const data = useData();
  const wish = useStore(data.votes).get(id);
  const shown = wish ?? voted;
  const hacklet = useHacklet();
  const toggle = async () => {
    const session = data.session.getSnapshot();
    if (!session.value || session.status !== "ready") {
      show({ text: "Refresh Hacker News to verify the current account." });
      return;
    }
    const account = session.value.name;
    const epoch = data.epoch.getSnapshot();
    const owns = () => {
      const live = data.session.getSnapshot();
      return data.epoch.getSnapshot() === epoch && live.status === "ready" && !!live.value && live.value.name === account;
    };
    const release = data.votes.reserve(id, !shown);
    if (!release) return;
    const key = "vote:" + id;
    const uncertain = (receipt?: { consume(): Promise<unknown> }) => owns() && show({
      text: "Check your vote on Hacker News. The page has not confirmed it.",
      ...(receipt ? { action: { label: "I checked", run: async () => {
        if (owns()) await receipt.consume();
      } } } : {}),
    });
    try {
      const previous = await hacklet.actions.lookup(account, key);
      if (!owns()) return;
      if (previous.some(entry => entry.state === "dispatching")) return uncertain();
      const unknown = previous.filter(entry => entry.state === "unknown");
      if (unknown.length) {
        show({ text: "Verify the last vote on Hacker News before voting again.", action: {
          label: "I checked", run: async () => { for (const entry of unknown) if (owns()) await entry.consume(); },
        } });
        return;
      }
      const grant = await hacklet.actions.begin(account, key, !shown);
      if (!owns()) {
        await (await grant.finish("reject")).consume();
        return;
      }
      const result = await setVoted({ receipt: grant.submission, account, id, voted: !shown }).catch(() => null);
      if (!result) {
        return uncertain(await grant.finish("unknown"));
      }
      // HN changes the arrow optimistically. Only a pre-existing value is a no-op.
      const verdict = result.noop ? "confirm" : result.outcome === "failed" || result.outcome === "cancelled" ? "reject" : "unknown";
      const receipt = await grant.finish(verdict);
      if (verdict === "unknown") return uncertain(receipt);
      if (verdict === "reject" && owns()) show({ text: "Hacker News could not apply this vote." });
      await receipt.consume();
    } catch { uncertain(); }
    finally { release(); }
  };
  return { shown, busy: wish !== undefined, toggle };
}

type Vote = ReturnType<typeof useVote>;

/** The upvote arrow. Signed out, HN shows no arrows, and neither does the app. */
function VoteButton({ vote, canVote, title, signedIn, small = false }: {
  vote: Vote; canVote: boolean; title: string; signedIn: boolean; small?: boolean;
}) {
  const className = `vote${small ? " small" : ""}${vote.shown ? " voted" : ""}`;
  // Signed out no row has an arrow, so none keeps the arrow's space either.
  if (!signedIn) return null;
  if (!canVote && !vote.shown) return <span className={className} aria-hidden="true" />;
  return <button type="button" className={className} aria-pressed={vote.shown} disabled={vote.busy}
    aria-label={vote.shown ? `Upvoted, remove upvote: ${title}` : `Upvote: ${title}`} onClick={vote.toggle}>
    <Icon name="up" filled={vote.shown} className={vote.busy && vote.shown ? "pop" : undefined} />
  </button>;
}

/** Opens the save editor for a story read from the current page. */
export function useSaveStory() {
  const { navigate } = useRouter();
  return (story: Story) => navigate({ screen: "save", params: { snapshot: JSON.stringify(snapshotOf(story)), fresh: "1" } });
}

/** The longest last word kept on one line with the website cue. */
const LAST_WORD_MAX = 24;

/**
 * A story title that opens its article, or its discussion for a text post. An article is another
 * website, so the title carries the one website cue of the row; the domain is in the meta line.
 */
export function StoryTitle({ title, articleUrl, discussionUrl, heading = false }: {
  title: string; articleUrl: string | null; discussionUrl: string; heading?: boolean;
}) {
  const Title = heading ? "h1" : "h2";
  // The website cue stays on the line of the title's last word instead of wrapping alone. A long
  // last word, a URL say, may still wrap anywhere, and the cue with it.
  const split = title.search(/\S+$/);
  const last = articleUrl && split >= 0 && title.length - split <= LAST_WORD_MAX ? split : title.length;
  return <Title className="story-title">
    <Link url={articleUrl ?? discussionUrl}>{title.slice(0, last)}{articleUrl && (last < title.length
      ? <span className="nowrap">{title.slice(last)}{" "}<WebsiteCue /></span>
      : <>{" "}<WebsiteCue /></>)}</Link>
  </Title>;
}

/** The number in HN's "12 comments"; "discuss" has none yet. */
const commentCount = (text: string) => /^\d[\d,]*/.exec(text)?.[0] ?? "0";

/**
 * A tap on a row's free space opens its discussion; its links and buttons keep their own action.
 * The discussion is also the comments chip, so the row's tap only widens a target.
 */
export function useRowOpen(url: string | null, prepare?: () => void) {
  const open = useOpenUrl();
  // Opens on the finger's lift (see `tap`); a selection or a press on a link or button opens nothing.
  return url ? tap(() => open(url), prepare) : undefined;
}

const source = (story: Story) => story.domain ?? (/^Ask HN:/i.test(story.title) ? "ask" : null);
const points = (story: Story) => story.score?.replace(/\s+points?$/, "");

function SymbolIcon({ path }: { path: string }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="icon"><path d={path} /></svg>;
}

/** Never manufacture an HN action URL. Moderation stays on the item's own website page. */
export function StoryActions({ story, signedIn, close }: { story: Story; signedIn: boolean; close(): void }) {
  const vote = useVote(story.id, story.voted);
  const saved = useIsSaved(story.id);
  const save = useSaveStory();
  const share = useShareLink();
  const { show } = useToast();
  const open = useOpenUrl();
  const { status, viewWebsite, reload } = useRouter();
  const discussion = itemUrl(story.id);
  const link = story.articleUrl ?? discussion;
  const choose = (run: () => unknown) => () => { close(); run(); };
  const website = () => {
    if (status().url !== discussion) open(discussion);
    viewWebsite();
  };
  const copy = async () => show({ text: await copyLink(discussion) ? "Link copied" : "Couldn't copy the link. Try Share." });
  return <StorySheet close={close}>
    <div className="story-preview">
      <strong>{story.title}</strong>
      <div className="story-facts">
        {source(story) && <span className="row-domain">{source(story)}</span>}
        {story.score && <span>{points(story)} pts</span>}
        <span>{story.submitter}</span><span>{shortAge(story.age)}</span>
      </div>
    </div>
    {(!signedIn || story.canVote || vote.shown) && <button type="button" disabled={vote.busy}
      onClick={choose(() => signedIn ? vote.toggle() : open(loginUrl("item?id=" + story.id)))}>
      <Icon name="up" filled={vote.shown} />{!signedIn ? "Sign in to upvote" : vote.shown ? "Remove upvote" : "Upvote"}
      {signedIn && <small>Swipe right</small>}
    </button>}
    <button type="button" onClick={choose(() => save(story))}><Icon name="bookmark" filled={saved} />
      {saved ? "Edit saved story" : "Save to folder…"}<small>Swipe left</small>
    </button>
    <button type="button" onClick={choose(() => share(story.title, discussion))}>
      <SymbolIcon path="M12 15V3m-5 5 5-5 5 5M4 13v7h16v-7" />Share
    </button>
    <button type="button" onClick={choose(copy)}>
      <SymbolIcon path="M10 13a5 5 0 0 0 7 .1l3-3a5 5 0 1 0-7-7l-2 2M14 11a5 5 0 0 0-7-.1l-3 3a5 5 0 1 0 7 7l2-2" />Copy link
    </button>
    {story.articleUrl && <button type="button" onClick={choose(() => open(link))}>
      <SymbolIcon path="M10 5H4v15h15v-6M14 3h7v7m-11 4L21 3" />Open article
    </button>}
    <button type="button" onClick={choose(website)}><Icon name="comment" />View on HN<small>{story.comments}</small></button>
    {status().routeId === "item" && <button type="button" onClick={choose(() => reload())}><Icon name="refresh" />Refresh</button>}
    {signedIn && <>
      <button type="button" onClick={choose(website)}><SymbolIcon path="m3 3 18 18M9 5a12 12 0 0 1 13 7l-3 4M5 6l-3 6q5 10 15 6M9 9a4 4 0 0 0 6 6" />Hide on HN <WebsiteCue /></button>
      <button type="button" className="flag-story" onClick={choose(website)}><SymbolIcon path="M5 21V3h13l-3 5 3 5H5" />Flag on HN <WebsiteCue /></button>
    </>}
  </StorySheet>;
}

function highlighted(title: string, query?: string) {
  const terms = query?.trim().split(/\s+/).filter(term => term && !term.includes(":"));
  if (!terms?.length) return title;
  const escaped = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return title.split(new RegExp("(" + escaped.join("|") + ")", "giu")).map((text, i) =>
    i % 2 ? <mark key={i}>{text}</mark> : text);
}

/** A list row. Titles follow the submitted link and the comment rail opens the discussion. */
export const StoryRow = memo(function StoryRow({ story, signedIn, rank = true, highlight }: {
  story: Story; signedIn: boolean; rank?: boolean; highlight?: string;
}) {
  const vote = useVote(story.id, story.voted);
  const save = useSaveStory();
  const saved = useIsSaved(story.id);
  const discussion = itemUrl(story.id);
  const [menu, setMenu] = useState(false);
  const label = useSavedLabel(story.id);
  const canVote = signedIn && (story.canVote || vote.shown);
  const gestures = useStoryGestures(story.id, () => setMenu(true), canVote && !vote.busy ? vote.toggle : null, () => save(story));
  const openRow = useRowOpen(discussion, () => rememberStory(story));
  const score = <><Icon name="up" filled />{points(story)}</>;
  const menuLabel = "Actions for " + story.title;
  return <>
    <div className="story-swipe" {...gestures}>
      <article className="feed-row" {...openRow}>
        {rank && <button type="button" className="story-number" aria-label={menuLabel} aria-haspopup="dialog"
          onClick={() => setMenu(true)}>{story.rank ?? "…"}</button>}
        <div className="story-body">
          <h2 className="story-title"><Link url={story.articleUrl ?? discussion}>{highlighted(story.title, highlight)}</Link></h2>
          {story.excerpt && <p className="story-excerpt">{story.excerpt}</p>}
          <div className="story-facts">
            {source(story) && <span className="row-domain">{source(story)}</span>}
            {saved && <button type="button" className="story-tag" onClick={() => save(story)}>
              <Icon name="bookmark" filled />{label}
            </button>}
          </div>
          <div className="story-facts">
            {story.score && (canVote
              ? <button type="button" className="story-points" disabled={vote.busy} aria-pressed={vote.shown}
                aria-label={(vote.shown ? "Remove upvote, " : "Upvote, ") + story.score} onClick={vote.toggle}>{score}</button>
              : <span className="story-points" aria-label={story.score}>{score}</span>)}
            {story.submitter && <Link url={userUrl(story.submitter)}>{story.submitter}</Link>}
            <span>{shortAge(story.age)}</span>
            {!rank && <button type="button" className="story-more" aria-label={menuLabel} aria-haspopup="dialog"
              onClick={() => setMenu(true)}>•••</button>}
          </div>
        </div>
        {story.comments && <Link url={discussion} className="comment-rail" label={story.comments + ": " + story.title}>
          <SymbolIcon path="M3 4h18v13H9l-6 4z" /><span>{commentCount(story.comments)}</span>
        </Link>}
      </article>
    </div>
    {menu && <StoryActions story={story} signedIn={signedIn} close={() => setMenu(false)} />}
  </>;
});

/**
 * The notice under a comment the applet holds only the start of. HN's page in the context lists
 * the comment, so it scrolls there and shows the website, where the whole text is.
 */
export function TooLong({ id }: { id: string }) {
  const showComment = useCommand<{ id: string }>("showComment");
  const { viewWebsite } = useRouter();
  const { show } = useToast();
  const failed = () => show({ text: "Couldn't open the comment on the website. Try again." });
  const open = () => void showComment({ id }).then(result => {
    if (result.outcome === "failed") failed();
    else viewWebsite();
  }, failed);
  return <p className="meta note too-long">Comment too long to show here ·{" "}
    <button type="button" className="text-button" onClick={open}>Open on the website <WebsiteCue /></button>
  </p>;
}

/** HN's reply page for a comment, which returns to the comment in its thread. */
const replyUrl = (id: string, storyId: string) =>
  `${ORIGIN}/reply?id=${id}&goto=${encodeURIComponent(`item?id=${storyId}#${id}`)}`;

/**
 * A comment in a thread or at the top of its own page.
 * `onLink` handles links in the text, so links to comments on the same page can reveal them.
 */
export const CommentRow = memo(function CommentRow({ entry, storyId, signedIn, collapsed, hidden, onToggle, onLink, head = false }: {
  entry: CommentEntry;
  storyId: string;
  signedIn: boolean;
  collapsed?: boolean;
  hidden?: number;
  onToggle?: (id: string) => void;
  onLink: (url: string) => void;
  head?: boolean;
}) {
  const open = useOpenUrl();
  const vote = useVote(entry.id, entry.voted);
  const author = entry.author ?? "unknown";
  const { navigate } = useRouter();
  const session = useStore(useData().session).value;
  // Signed out, HN's reply link leads to its login page, which returns to the reply form.
  const reply = signedIn ? replyUrl(entry.id, storyId) : loginUrl(replyUrl(entry.id, storyId).slice(ORIGIN.length + 1));
  const compose = () => {
    if (!signedIn || !session) return open(reply);
    navigate({ screen: "reply", params: {
      parent: entry.id, owner: session.name, author: entry.author ?? "", age: entry.age ?? "",
      quote: entry.parts.map(part => part.text).join("").slice(0, 500), title: entry.onStory?.title ?? "",
    } });
  };
  return <article className={`comment${entry.depth === 0 ? " top" : ""}${collapsed ? " collapsed" : ""}`} id={`comment-${entry.id}`}
    style={{ "--depth": Math.min(entry.depth, 8) } as CSSProperties}>
    <header className="comment-head">
      {/* In a list the story's title follows on the same line, cut with an ellipsis. */}
      <Meta className={head && entry.onStory ? "one-line" : undefined} parts={[
        entry.author && <Link url={userUrl(entry.author)} className="author">{entry.author}</Link>,
        entry.age,
        head && entry.onStory && <Link url={itemUrl(entry.onStory.id)}>on: {entry.onStory.title}</Link>,
        collapsed && hidden ? `${hidden} more` : null,
      ]} />
      <VoteButton small vote={vote} canVote={entry.canVote} title={`comment by ${author}`} signedIn={signedIn} />
      {onToggle && <button type="button" className={`icon-button toggle${collapsed ? " closed" : ""}`} aria-expanded={!collapsed}
        aria-label={collapsed ? `Show comment by ${author}${hidden ? ` and ${hidden} more` : ""}` : `Hide comment by ${author}`}
        onClick={() => onToggle(entry.id)}>
        <Icon name="chevron" />
      </button>}
    </header>
    {!collapsed && <>
      <RichText parts={entry.parts} onLink={onLink} />
      {entry.tooLong && <TooLong id={entry.id} />}
      {(entry.links.length > 0 || entry.canReply) && <nav className="comment-actions" aria-label="Comment actions">
        {entry.links.map(link => <button type="button" key={link.label + link.url} className="text-button quiet" onClick={() => onLink(link.url)}>
          {link.label.charAt(0).toUpperCase() + link.label.slice(1)}
        </button>)}
        {entry.canReply && <button type="button" className="text-button" aria-label={`Reply to ${author}`} onClick={compose}>
          Reply {!signedIn && <WebsiteCue />}
        </button>}
      </nav>}
    </>}
  </article>;
});
