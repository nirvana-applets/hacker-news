import type { Genesis } from "@nirvanacp/sdk";
import { ORIGIN } from "../model.ts";
import { whenScreen } from "../routes.ts";
import { pageKey } from "../shared/feeds.ts";
import { CONTEXT } from "./index.ts";
import type { DraftValue } from "./draft.ts";

/** How long a write waits for HN's page it needs to load. */
const LOAD_MS = 15_000;
/** How long a sign-out that left the page without a verdict waits for the page to show no account. */
const SIGNED_OUT_WAIT_MS = 5_000;

/**
 * HN decides a submission: the new story, the list of new stories or an existing discussion of
 * the same link mean it took the post; its form again means it refused it.
 */
const SUBMITTED = { url: [...whenScreen("item"), ...whenScreen("feed")], notUrl: whenScreen("post") };

const pathOf = (url: string | undefined) => {
  try {
    const parsed = new URL(url ?? "");
    return parsed.origin === ORIGIN ? parsed.pathname : null;
  } catch {
    return null;
  }
};

export type PostOutcome =
  | { kind: "accepted" }
  | { kind: "unknown" }
  /** HN showed its form again; its message is in the `submit.form` feed under `key`. */
  | { kind: "rejected"; key: string | null }
  /** HN showed no submit form: it asks for the account first. */
  | { kind: "no-form" }
  | { kind: "failed" };

/**
 * Sends the applet's draft through HN's own form, so HN's tokens never leave the page: the
 * context opens `/submit` (unless it already shows HN's form), each field is filled with the
 * page module's `setField`, and `submit` posts HN's form. HN's next page is the verdict.
 */
export async function sendPost(genesis: Genesis, draft: DraftValue): Promise<PostOutcome> {
  const page = genesis.context(CONTEXT);
  try {
    const path = pathOf(page.state.url);
    if (path !== "/submit" && path !== "/r") {
      await page.navigate(`${ORIGIN}/submit`);
      await page.wait({ url: { pattern: "/submit" } }, LOAD_MS);
    }
    await page.wait({ read: { reader: "ready.submit" } }, LOAD_MS);
  } catch {
    return { kind: "failed" };
  }
  for (const [name, value] of [["title", draft.title.trim()], ["url", draft.url.trim()], ["text", draft.text]] as const) {
    const result = await page.invoke("setField", { name, value });
    if (result.outcome !== "observed") return /no .* field/.test(result.message ?? "") ? { kind: "no-form" } : { kind: "failed" };
  }
  const result = await page.invoke("submit", undefined, { navigates: true, expect: SUBMITTED });
  if (result.outcome === "observed") return { kind: "accepted" };
  if (result.code === "REJECTED") return { kind: "rejected", key: pageKey(page.state.url) };
  if (result.outcome === "unknown") return { kind: "unknown" };
  return { kind: "failed" };
}

/**
 * Signs out with HN's own logout link (the page module's `signOut`), from the page the context
 * shows, or from HN's front page when that page has no top bar. HN's next page showing no account
 * is the evidence.
 */
export async function signOut(genesis: Genesis): Promise<boolean> {
  const page = genesis.context(CONTEXT);
  const expect = { read: { reader: "signedOut" } };
  const attempt = async () => {
    const result = await page.invoke("signOut", undefined, { expect });
    if (result.outcome === "observed" || result.code === "CONTEXT_REPLACED") return true;
    if (result.outcome === "unknown") {
      return page.wait({ read: { reader: "signedOut" } }, SIGNED_OUT_WAIT_MS).then(() => true, () => false);
    }
    return null;
  };
  try {
    const first = await attempt();
    if (first !== null) return first;
    // No logout link here, such as on the submit form or the search site: HN's front page has one.
    await page.navigate(`${ORIGIN}/news`);
    await page.wait({ url: { pattern: "/news" } }, LOAD_MS);
    await page.wait({ read: { reader: "ready.hn" } }, LOAD_MS);
    return (await attempt()) === true;
  } catch {
    return false;
  }
}
