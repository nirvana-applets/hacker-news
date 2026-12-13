import { useData } from "../ui/data";
import { memo, useRef, useState, type CSSProperties } from "react";
import { useHacklet, useCommand, usePending, useRouter, type PendingInput } from "hacklet/sdk/react";
import { snapshotOf, useIsSaved } from "../library";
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

/** The args of a pending `invoke` of `command`, or undefined. */
export function invoked<A>(input: PendingInput, command: string): A | undefined {
  return input.op === "invoke" && input.args.command === command ? input.args.args as A : undefined;
}

interface VoteArgs { account: string; id: string; voted: boolean }

/**
 * The vote an item shows and a way to change it. A pending `setVoted` call shows its target
 * state at once until the page confirms it; the page module's `setVoted` clicks HN's own vote
 * link. A vote that fails, or whose result never shows, says so in a toast.
 */
function useVote(id: string, voted: boolean) {
  const pending = usePending();
  const setVoted = useCommand<VoteArgs>("setVoted");
  const { show } = useToast();
  const call = [...pending].reverse().map(input => invoked<VoteArgs>(input, "setVoted")).find(args => args?.id === id);
  const lock = useRef<string | null>(null);
  const [wish, setWish] = useState<VoteArgs | null>(null);
  const shown = wish?.id === id ? wish.voted : call ? call.voted : voted;
  const data = useData();
  const hacklet = useHacklet();
  const toggle = async () => {
    const session = data.session.getSnapshot();
    if (!session.value || session.status !== "ready") {
      show({ text: "Refresh Hacker News to verify the current account." });
      return;
    }
    const account = session.value.name;
    if (lock.current === id) return;
    lock.current = id;
    setWish({ id, account, voted: !shown });
    const key = "vote:" + id;
    const uncertain = () => show({ text: "Check your vote on Hacker News. The page has not confirmed it." });
    try {
      const previous = await hacklet.actions.lookup(account, key);
      if (previous.some(entry => entry.state === "dispatching")) return uncertain();
      const unknown = previous.filter(entry => entry.state === "unknown");
      if (unknown.length) {
        show({ text: "Verify the last vote on Hacker News before voting again.", action: {
          label: "I checked", run: async () => { for (const entry of unknown) await entry.consume(); },
        } });
        return;
      }
      const grant = await hacklet.actions.begin(account, key, !shown);
      const result = await setVoted({ account, id, voted: !shown });
      // HN changes the arrow optimistically. Only a pre-existing value is a no-op.
      const verdict = result.noop ? "confirm" : result.outcome === "failed" || result.outcome === "cancelled" ? "reject" : "unknown";
      const receipt = await grant.finish(verdict);
      if (verdict === "unknown") return uncertain();
      if (verdict === "reject") show({ text: "Hacker News could not apply this vote." });
      await receipt.consume();
    } catch { uncertain(); }
    finally {
      if (lock.current === id) { lock.current = null; setWish(null); }
    }
  };
  return { shown, busy: wish?.id === id || call !== undefined, toggle };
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
function useSaveStory() {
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

/** A story in a list or at the top of its discussion. */
export const StoryRow = memo(function StoryRow({ story, signedIn, heading = false, rank = true }: {
  story: Story; signedIn: boolean; heading?: boolean; rank?: boolean;
}) {
  const vote = useVote(story.id, story.voted);
  const save = useSaveStory();
  const saved = useIsSaved(story.id);
  const discussion = itemUrl(story.id);
  // The press readies the story's head for the discussion's first frame (see `knownStory`).
  const openRow = useRowOpen(heading ? null : discussion, () => rememberStory(story));
  return <article className={`story${heading ? " heading" : " tappable"}`} {...openRow}>
    {rank && !heading && <span className="rank" aria-hidden="true">{story.rank ?? ""}</span>}
    <VoteButton vote={vote} canVote={story.canVote} title={story.title} signedIn={signedIn} />
    <div className="story-body">
      <StoryTitle heading={heading} title={story.title} articleUrl={story.articleUrl} discussionUrl={discussion} />
      <Meta parts={[
        story.domain,
        story.score,
        story.age,
        // The thread's head links the submitter's profile; a list row keeps one target per action.
        story.submitter && (heading ? <Link url={userUrl(story.submitter)}>{story.submitter}</Link> : story.submitter),
      ]} />
    </div>
    {story.comments && !heading && <Link url={discussion} className="comments-chip" label={`${story.comments}: ${story.title}`}>
      <Icon name="comment" /><span>{commentCount(story.comments)}</span>
    </Link>}
    <button type="button" className="icon-button save-button" aria-pressed={saved}
      aria-label={saved ? `Saved, edit or remove: ${story.title}` : `Save story: ${story.title}`} onClick={() => save(story)}>
      <Icon name="bookmark" filled={saved} />
    </button>
  </article>;
});

/**
 * The notice under a comment the applet holds only the start of. HN's page in the context lists
 * the comment, so it scrolls there and shows the website, where the whole text is.
 */
function TooLong({ id }: { id: string }) {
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
  // Signed out, HN's reply link leads to its login page, which returns to the reply form.
  const reply = signedIn ? replyUrl(entry.id, storyId) : loginUrl(replyUrl(entry.id, storyId).slice(ORIGIN.length + 1));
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
        {/* HN's reply form is the website, so Reply keeps the website cue. */}
        {entry.canReply && <button type="button" className="text-button" aria-label={`Reply to ${author} on the website`} onClick={() => open(reply)}>
          Reply <WebsiteCue />
        </button>}
      </nav>}
    </>}
  </article>;
});
