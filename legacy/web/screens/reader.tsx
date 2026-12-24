import { useRouter, useScreen } from "hacklet/sdk/react";
import { ShareButton } from "../components/share";
import { useSaveStory, useVote } from "../components/story";
import { Link, loginUrl, RichText } from "../components/ui";
import { useIsSaved } from "../library";
import { itemUrl, userUrl, type Story } from "../model";
import { usePageStatus, useScreenKey, useSignedIn } from "../screen";
import { useSettings } from "../settings";
import { FEEDS, type ItemValue } from "../shared/feeds";
import { useFeed } from "../ui/data";
import { PageScroller, ScreenHead, useOpenUrl } from "../ui/frame";
import { Icon } from "../ui/icons";
import { Notice, WebsiteCue } from "../ui/states";
import "./reader.css";

export function ReaderSize() {
  const [settings, save] = useSettings();
  return <label className="reader-size">
    <strong aria-hidden="true">Aa</strong>Text
    <select aria-label="Reading text size" value={settings.textSize} onChange={event => {
      const textSize = event.target.value;
      if (textSize === "small" || textSize === "default" || textSize === "large") void save({ ...settings, textSize });
    }}>
      <option value="small">Small</option>
      <option value="default">Default</option>
      <option value="large">Large</option>
    </select>
  </label>;
}

export function ReaderTitle() {
  return <div className="reader-title"><h1>Reader</h1><span>news.ycombinator.com</span></div>;
}

function ReaderActions({ story }: { story: Story }) {
  const { back, viewWebsite } = useRouter();
  const open = useOpenUrl();
  const page = usePageStatus("primary");
  const signedIn = useSignedIn(page);
  const saved = useIsSaved(story.id);
  const save = useSaveStory();
  const vote = useVote(story.id, story.voted);
  const canVote = !signedIn || (!page.stale && (story.canVote || vote.shown));
  const voteLabel = !signedIn ? "Sign in to upvote" : vote.shown ? "Remove upvote" : "Upvote";
  return <footer className="reader-actions">
    <button type="button" onClick={() => back()} aria-label={story.comments ?? "Comments"}>
      <Icon name="comment" />{story.comments?.match(/^[\d,]+/)?.[0] ?? "Comments"}
    </button>
    <button type="button" aria-label={voteLabel + (story.score ? ", " + story.score : "")} aria-pressed={vote.shown}
      disabled={vote.busy || !canVote}
      onClick={() => signedIn ? vote.toggle() : open(loginUrl("item?id=" + story.id))}>
      <Icon name="up" filled={vote.shown} />{story.score?.split(" ")[0] ?? "Vote"}
    </button>
    <button type="button" aria-pressed={saved} onClick={() => save(story)}>
      <Icon name="bookmark" filled={saved} />{saved ? "Saved" : "Save"}
    </button>
    <ReaderSize />
    <button type="button" onClick={() => viewWebsite()}><WebsiteCue />View on HN</button>
  </footer>;
}

/** Read HN's own post text from the same item feed as the discussion underneath. */
export function ReaderScreen() {
  const id = useScreen()?.params.id;
  const item = useFeed<never, ItemValue>(FEEDS.item, useScreenKey("item", "primary")).value;
  const head = item?.head;
  const story = head?.story;
  if (!story || story.id !== id || !head.text.length) return <>
    <ScreenHead title="Reader" />
    <Notice title="Post text unavailable"><p>Return to the discussion and refresh the post.</p></Notice>
  </>;
  const kind = story.title.match(/^(Ask HN|Show HN|Launch HN|Tell HN|Poll):/i)?.[1] ?? "Hacker News";
  return <>
    <ScreenHead actions={<ShareButton title={story.title} url={itemUrl(story.id)} />}><ReaderTitle /></ScreenHead>
    <PageScroller busy={false} pull={false} className="reader-page">
      <article className="reader-article">
        <p className="reader-kicker">{kind}</p>
        <h2>{story.title}</h2>
        {(story.submitter || story.age) && <div className="reader-byline">
          {story.submitter && <span aria-hidden="true">{story.submitter.charAt(0).toUpperCase()}</span>}
          <div>{story.submitter && <Link url={userUrl(story.submitter)}>{story.submitter}</Link>}
            {story.age && <p>{story.age}</p>}</div>
        </div>}
        <RichText parts={head.text} />
      </article>
    </PageScroller>
    <ReaderActions story={story} />
  </>;
}
