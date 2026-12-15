import { ReaderSize, ReaderTitle } from "./reader";
import type { InfoData } from "../model";
import { InlineError } from "../components/states";
import { RichText } from "../components/ui";
import { PageScroller, RefreshButton, ScreenHead } from "../ui/frame";
import { InfoSkeleton } from "../ui/skeletons";
import { LoadError, useSawLoading } from "../ui/states";
import { onScreen, useRefresh, usePageStatus, useScreenKey } from "../screen";
import { FEEDS } from "../shared/feeds";
import { useFeed } from "../ui/data";

/** HN's information pages (guidelines, FAQ, formatting, lists, leaders) as formatted text. */
export function InfoScreen() {
  const page = usePageStatus();
  const watch = useFeed<never, InfoData>(FEEDS.info, useScreenKey("info"));
  const here = onScreen(page, "info");
  const data = here ? watch.value : null;
  const { busy, failed: refreshFailed, retry } = useRefresh(page);
  const failed = page.status === "error" || (here && watch.status === "error");
  const fadeIn = useSawLoading(!data && !failed);

  return <>
    <ScreenHead actions={<><ReaderSize /><RefreshButton busy={busy} onRefresh={retry} /></>}><ReaderTitle /></ScreenHead>
    {!data ? (failed ? <LoadError error={page.error ?? watch.error} site="Hacker News" /> : <InfoSkeleton />)
      : <PageScroller busy={busy} className="reader-page">
        <div className={fadeIn ? "reveal" : undefined}>
          {refreshFailed && <InlineError onRetry={retry}>Couldn't refresh. Showing the last copy.</InlineError>}
          <article className="reader-article">
            <p className="reader-kicker">Hacker News</p>
            <h2>{data.title}</h2>
            <RichText parts={data.parts} />
          </article>
        </div>
      </PageScroller>}
  </>;
}
