import { useEffect } from "react";
import { useRouter, useScreenActive } from "hacklet/sdk/react";
import { ORIGIN, userUrl, validUserName, type UserData } from "../model";
import { InlineError } from "../components/states";
import { formatCount, RichText } from "../components/ui";
import { ShareButton } from "../components/share";
import { PageScroller, RefreshButton, ScreenHead } from "../ui/frame";
import { ProfileSkeleton } from "../ui/skeletons";
import { LoadError, Notice } from "../ui/states";
import { dataOf, onScreen, useRefresh, usePageStatus, useScreenKey } from "../screen";
import { FEEDS, pageKey } from "../shared/feeds";
import { useFeed } from "../ui/data";
import "./profile.css";

const LISTS = [
  ["/submitted", "Submissions"], ["/threads", "Comments"], ["/favorites", "Favorites"],
] as const;
const listUrl = (path: string, name: string) => ORIGIN + path + "?id=" + encodeURIComponent(name);

export function isProfileFeed(url: string | null) {
  if (!url) return false;
  const { origin, pathname, searchParams } = new URL(url);
  return origin === ORIGIN && validUserName(searchParams.get("id")) && LISTS.some(([path]) => path === pathname);
}

export function ProfileShare({ url }: { url: string }) {
  const name = new URL(url).searchParams.get("id");
  return validUserName(name) ? <ShareButton title={name} url={userUrl(name)} /> : null;
}

/** Keep the public profile above the routed list. A direct list link may have no profile in memory. */
export function ProfileBanner({ url }: { url: string }) {
  const { pathname, searchParams } = new URL(url);
  const name = searchParams.get("id");
  const profile = useFeed<never, UserData>(FEEDS.profile, validUserName(name) ? pageKey(userUrl(name)) : null).value;
  return validUserName(name) ? <Profile name={name} profile={profile?.name === name ? profile : null} path={pathname} /> : null;
}

function Profile({ name, profile, path }: { name: string; profile: UserData | null; path: string }) {
  const { navigate } = useRouter();
  return <section className="hn-profile" aria-label={name}>
    <div className="profile-identity">
      <span className="profile-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <div>
        <h2>{name}</h2>
        {!profile && <button type="button" onClick={() => navigate({ url: userUrl(name) })}>View profile</button>}
      </div>
    </div>
    {(profile?.karma || profile?.created) && <dl className="profile-stats">
      {profile.karma && <div><dt>Karma</dt><dd>{formatCount(profile.karma)}</dd></div>}
      {profile.created && <div><dt>Joined</dt><dd>{profile.created}</dd></div>}
    </dl>}
    {!!profile?.about.length && <RichText parts={profile.about} />}
    <nav aria-label={name + " on Hacker News"}>
      {LISTS.map(([route, label]) => <button type="button" key={route}
        aria-current={route === path ? "page" : undefined}
        onClick={() => route !== path && navigate({ url: listUrl(route, name), mode: "replace" })}>{label}</button>)}
    </nav>
  </section>;
}

/** Read the profile first, then show submissions in the same history slot. */
export function UserScreen() {
  const page = usePageStatus();
  const active = useScreenActive();
  const { navigate, status: live } = useRouter();
  const watch = useFeed<never, UserData>(FEEDS.profile, useScreenKey("user"));
  const here = onScreen(page, "user");
  const data = here ? watch.value : null;
  const { busy, failed: refreshFailed, retry } = useRefresh(page);
  const status = dataOf(here, watch);
  const failed = page.status === "error" || status === "failed";
  const missing = !data && !failed && page.status === "ready" && !page.stale && status === "empty";

  useEffect(() => {
    if (!active || !data || page.stale || page.status !== "ready" || watch.status !== "ready") return;
    if (data.name !== page.params.id || live().url !== page.url) return;
    navigate({ url: listUrl("/submitted", data.name), mode: "replace" });
  }, [active, data, page.stale, page.status, page.url, page.params.id, watch.status, live, navigate]);

  return <>
    <ScreenHead title="Profile" actions={<>
      <RefreshButton busy={busy} onRefresh={retry} />
      {data && <ShareButton title={data.name} url={userUrl(data.name)} />}
    </>} />
    {!data ? (failed ? <LoadError error={page.error ?? watch.error} site="Hacker News" />
      : missing ? <div className="screen"><Notice title="No such user"><p>Hacker News has no profile with this name.</p></Notice></div>
      : <ProfileSkeleton />)
      : <PageScroller busy={busy}>
        {refreshFailed && <InlineError onRetry={retry}>Couldn't refresh. Showing the last copy.</InlineError>}
        <Profile name={data.name} profile={data} path="/user" />
      </PageScroller>}
  </>;
}
