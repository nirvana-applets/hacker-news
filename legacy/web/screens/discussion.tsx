import { memo, type CSSProperties } from "react";
import { useRouter } from "hacklet/sdk/react";
import { itemUrl, userUrl, type Story, type CommentEntry } from "../model";
import { useIsSaved } from "../library";
import { Link, loginUrl, RichText } from "../components/ui";
import { TooLong, useSaveStory, useVote } from "../components/story";
import { shortAge, useShareLink } from "../components/storyActions";
import { useOpenUrl } from "../ui/frame";
import { Icon } from "../ui/icons";
import { WebsiteCue } from "../ui/states";

export function DiscussionStory({ story, signedIn, hasText, stale }: { story: Story; signedIn: boolean; hasText: boolean; stale: boolean }) {
  const vote = useVote(story.id, story.voted);
  const saved = useIsSaved(story.id);
  const save = useSaveStory();
  const share = useShareLink();
  const open = useOpenUrl();
  const { navigate } = useRouter();
  const read = () => hasText ? navigate({ screen: "reader", params: { id: story.id } }) : story.articleUrl && open(story.articleUrl);
  return <article className="discussion-story">
    <h1>{story.articleUrl ? <Link url={story.articleUrl}>{story.title}</Link> : story.title}</h1>
    {story.domain && <p className="discussion-domain">{story.domain}</p>}
    <div className="discussion-meta">
      {story.score && <strong>{story.score}</strong>}
      {story.submitter && <Link url={userUrl(story.submitter)}>{story.submitter}</Link>}
      <span>{shortAge(story.age)}</span><span>{story.comments}</span>
    </div>
    <div className="discussion-tools">
      {(!signedIn || story.canVote || vote.shown) && <button type="button" disabled={vote.busy || stale} aria-pressed={vote.shown}
        onClick={() => signedIn ? vote.toggle() : open(loginUrl("item?id=" + story.id))}>
        <Icon name="up" filled={vote.shown} />{vote.shown ? "Voted" : "Upvote"}{!signedIn && <WebsiteCue />}
      </button>}
      <button type="button" onClick={() => save(story)} aria-pressed={saved}><Icon name="bookmark" filled={saved} />{saved ? "Saved" : "Save"}</button>
      <button type="button" onClick={() => void share(story.title, itemUrl(story.id))}>
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M4 13v7h16v-7" /></svg>Share
      </button>
      {(story.articleUrl || hasText) && <button type="button" className="read-action" onClick={read}>
        {hasText ? <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6Q6 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14"/></svg> : <WebsiteCue />}Read
      </button>}
    </div>
  </article>;
}

interface ReplyProps {
  entry: CommentEntry;
  owner: string | null;
  submitter: string | null;
  collapsed?: boolean;
  hidden?: number;
  onToggle?: (id: string) => void;
  onLink: (url: string) => void;
  onReply: (entry: CommentEntry) => void;
  direct?: boolean;
  stale?: boolean;
}

export const DiscussionComment = memo(function DiscussionComment({
  entry, owner, submitter, collapsed, hidden, onToggle, onLink, onReply, direct, stale,
}: ReplyProps) {
  const vote = useVote(entry.id, entry.voted);
  const author = entry.author;
  const depth = Math.min(8, entry.depth);
  const toggle = onToggle && (() => onToggle(entry.id));
  return <article id={`comment-${entry.id}`} className={`discussion-comment${direct ? " direct-reply" : ""}`}
    style={{ "--depth": depth, "--rail": ["transparent", "var(--accent)", "#194dff", "#087e76", "#99670d"][depth ? (depth - 1) % 4 + 1 : 0] } as CSSProperties}>
    <header>
      {collapsed ? <button type="button" className="collapsed-branch" onClick={toggle} aria-expanded={false}>
        <span>[+]</span> <b>{author ?? "unknown"}</b> {hidden ? `${hidden} ${hidden === 1 ? "reply" : "replies"} collapsed` : "Comment collapsed"}
      </button> : <>
        {author ? <Link className="discussion-author" url={userUrl(author)}>{author}</Link> : <b>unknown</b>}
        {author && author === submitter && <span className="reply-tag op">OP</span>}
        {author && author === owner && <span className="reply-tag">YOU</span>}
        {direct && <strong>Reply to you</strong>}
      </>}
      <span>{shortAge(entry.age)}</span>
      {!collapsed && toggle && <button type="button" className="collapse-comment" onClick={toggle}
        aria-expanded="true" aria-label={`Collapse comment by ${author ?? "unknown"}`}>[−]</button>}
    </header>
    {!collapsed && <>
      <RichText parts={entry.parts} onLink={onLink} />
      {entry.tooLong && <TooLong id={entry.id} />}
      <nav aria-label="Comment actions">
        {entry.canReply && <button type="button" onClick={() => onReply(entry)}>Reply</button>}
        {onToggle && <button type="button" onClick={() => onLink(itemUrl(entry.id))}>Thread</button>}
        {owner && (entry.canVote || vote.shown) && <button type="button" disabled={vote.busy || stale} aria-pressed={vote.shown} onClick={vote.toggle}>
          {vote.shown ? "Voted" : "Upvote"}
        </button>}
        {entry.links.map(link => <button type="button" key={link.label + link.url} onClick={() => onLink(link.url)}>{link.label}</button>)}
      </nav>
    </>}
  </article>;
});
