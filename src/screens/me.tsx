import { useState } from "react";
import { useHacklet, useRouter, useStore } from "hacklet/sdk/react";
import { ORIGIN, userUrl } from "../model";
import { useSavedCount } from "../library";
import { useSettings } from "../settings";
import { themeName } from "../ui/themes";
import { signOut } from "../data/actions";
import { InlineError } from "../components/states";
import { formatCount } from "../components/ui";
import { useBusy, useToast } from "../ui/feedback";
import { PageScroller, ScreenHead, useOpenUrl } from "../ui/frame";
import { Icon } from "../ui/icons";
import { AccountSkeleton } from "../ui/skeletons";
import { LoadError, Notice, useSawLoading } from "../ui/states";
import { useData } from "../ui/data";
import { CONTEXT } from "../data/index";
import { dataOf, usePageStatus, viewOf } from "../screen";

/**
 * The Me tab, an applet screen. It shows the account HN's top bar showed last (the `session`
 * feed, kept across starts). Signed out, it offers HN's login page, which returns to HN's front
 * page; the session feed then names the account.
 */
export function MeScreen() {
  const hacklet = useHacklet();
  const app = useData();
  const session = useStore(app.session);
  const open = useOpenUrl();
  const { navigate } = useRouter();
  const { show } = useToast();
  const [leaving, runLeave] = useBusy();
  const [confirming, setConfirming] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const savedCount = useSavedCount();
  const [settings] = useSettings();
  const data = session.value || null;
  const signedOut = session.value === false;
  const page = usePageStatus(CONTEXT);
  // HN's page failed before any top bar came: the standard error with Retry, not a skeleton forever.
  const failedToLoad = !data && !signedOut && viewOf(page, [dataOf(true, session)]) === "error";
  const fadeIn = useSawLoading(!data && !signedOut && !failedToLoad);

  const leave = () => void runLeave(async () => {
    setFailed(false);
    if (!data || confirming !== data.name) return;
    const done = await signOut(hacklet, app, data.name);
    setFailed(!done);
    if (!done) return;
    setConfirming(null);
    show({ text: "Signed out of Hacker News" });
  });
  const signIn = () => navigate({ url: `${ORIGIN}/login?goto=news`, context: "primary" });
  const row = (label: string, url: string) => <button type="button" key={label} onClick={() => open(url)}>
    <span>{label}</span><Icon name="chevron" />
  </button>;
  // Saved stories and Settings live in the applet, so they are there signed in or out.
  const saved = <nav className="list" aria-label="This app">
    <button type="button" onClick={() => navigate({ screen: "saved", mode: "root" })}>
      <span>Saved stories</span><span className="list-end"><span className="meta">{savedCount.toLocaleString()}</span><Icon name="chevron" /></span>
    </button>
    <button type="button" onClick={() => navigate({ screen: "settings", mode: "push" })}>
      <span>Settings</span><span className="list-end"><span className="meta">{themeName(settings.theme)}</span><Icon name="chevron" /></span>
    </button>
  </nav>;
  const about = <nav className="list" aria-label="About Hacker News">
    {row("Guidelines", `${ORIGIN}/newsguidelines.html`)}
    {row("FAQ", `${ORIGIN}/newsfaq.html`)}
  </nav>;

  return <>
    <ScreenHead title="Me" />
    {signedOut ? <PageScroller busy={false} pull={false}>
        <div>
          <Notice title="Not signed in">
            <p>Sign in with your Hacker News account to vote, comment, post and see your lists.</p>
            <div className="row-buttons"><button type="button" className="button" onClick={signIn}>Sign in</button></div>
          </Notice>
          {saved}
          {about}
        </div>
      </PageScroller>
      : failedToLoad ? <LoadError error={page.error ?? session.error} site="Hacker News" />
      : !data ? <AccountSkeleton />
      : <PageScroller busy={false} pull={false}>
        <div className={fadeIn ? "reveal" : undefined}>
          <section className="card account">
            <h2>{data.name}</h2>
            {data.karma && <p className="meta">{formatCount(data.karma)} karma</p>}
          </section>
          <nav className="list" aria-label="Your Hacker News">
            {row("Profile", userUrl(data.name))}
            {row("My submissions", `${ORIGIN}/submitted?id=${encodeURIComponent(data.name)}`)}
            {row("My comments", `${ORIGIN}/threads?id=${encodeURIComponent(data.name)}`)}
            {row("HN favorites", `${ORIGIN}/favorites?id=${encodeURIComponent(data.name)}`)}
            {row("Upvoted", `${ORIGIN}/upvoted?id=${encodeURIComponent(data.name)}`)}
            {row("Hidden", `${ORIGIN}/hidden?id=${encodeURIComponent(data.name)}`)}
          </nav>
          {saved}
          <p className="meta note">Saved stories stay in this app and are separate from HN favorites.</p>
          {about}
          {failed && <InlineError>Check your account on Hacker News before trying to sign out again.</InlineError>}
          <div className="sign-out">
            {confirming === data.name
              ? <div className="confirm" role="group" aria-label="Confirm sign out">
                  <p>Sign out of Hacker News in this app?</p>
                  <div className="row-buttons">
                    <button type="button" className="button danger" disabled={leaving} aria-busy={leaving} onClick={leave}>
                      {leaving ? <><span className="spinner" aria-hidden="true" /> Signing out…</> : "Sign out"}
                    </button>
                    <button type="button" className="button secondary" disabled={leaving} onClick={() => setConfirming(null)}>Stay signed in</button>
                  </div>
                </div>
              : <button type="button" className="button secondary" onClick={() => setConfirming(data.name)}>Sign out</button>}
          </div>
        </div>
      </PageScroller>}
  </>;
}
