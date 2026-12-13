import type { ContextHandle, Hacklet } from "hacklet/sdk";
import type { FeedStore } from "hacklet/sdk/data";
import { ORIGIN, type SubmitForm } from "../model.ts";
import { whenScreen } from "../routes.ts";
import { FEEDS, pageKey, type ItemValue } from "../shared/feeds.ts";
import { CONTEXT, type AppData } from "./index.ts";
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
  | { kind: "accepted"; consume: () => Promise<unknown> }
  | { kind: "unverified" }
  | { kind: "unknown"; acknowledge?: () => Promise<unknown> }
  /** HN showed its form again, with its message when it gave one. */
  | { kind: "rejected"; error: string | null }
  /** HN showed its sign-in form, or no submit form: it asks for the account first. */
  | { kind: "signed-out" }
  | { kind: "failed" };

/** How long a refused post waits for the page to publish HN's message. */
const MESSAGE_WAIT_MS = 3_000;

/** The value a value feed holds once the page the context shows published it, or null after `ms`. */
function published<V>(store: FeedStore<never, V>, ms: number): Promise<V | null> {
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribe = () => {};
    const done = (value: V | null) => { clearTimeout(timer); unsubscribe(); resolve(value); };
    const check = () => {
      const snapshot = store.getSnapshot();
      if (snapshot.status === "ready") done(snapshot.value);
    };
    unsubscribe = store.subscribe(check);
    timer = setTimeout(() => done(null), ms);
    check();
  });
}

const pathnameOf = (url: string) => {
  try { return new URL(url).pathname; } catch { return null; }
};

/**
 * Returns the context to the page it showed before Post used it: back over the entries the post
 * added (HN's form, its verdict, a sign-in page the router opened), or, when that does not reach
 * it, a replace with that page. A post started on HN's form itself (an old link) stays there.
 */
async function restore(page: ContextHandle, prior: string, start: number) {
  const path = pathnameOf(prior);
  if (path === "/submit" || path === "/r") return;
  try {
    const steps = page.state.index - start;
    if (steps > 0 && page.state.url !== prior) {
      await page.back(steps);
      if (path) await page.wait({ url: { pattern: path } }, LOAD_MS).catch(() => {});
    }
    // A later navigation belongs to the reader. Never replace it after waiting for Back.
  } catch (error) {
    console.warn("Hacker News: Post could not return the page it used", error);
  }
}

/**
 * Sends the applet's draft through HN's own form, so HN's tokens never leave the page: the
 * context opens `/submit` (unless it already shows HN's form), each field is filled with the
 * page module's `setField`, and `submit` posts HN's form. HN's next page is the verdict. Post is
 * an overlay over the context's page, so whatever the verdict the context then returns to the
 * page it showed before.
 */
export async function sendPost(hacklet: Hacklet, data: AppData, draft: DraftValue): Promise<PostOutcome> {
  const page = hacklet.context(CONTEXT);
  const owner = data.session.getSnapshot();
  if (!owner.value) return { kind: "signed-out" };
  if (owner.status !== "ready") return { kind: "unverified" };
  const epoch = data.epoch.getSnapshot();
  const prior = page.state.url;
  const start = page.state.index;
  try {
    return await post(page, data, draft, hacklet.actions, owner.value.name, epoch);
  } catch {
    return { kind: "unknown" };
  } finally {
    if (data.epoch.getSnapshot() === epoch && ["/submit", "/r"].includes(pathOf(page.state.url) ?? "")) await restore(page, prior, start);
  }
}

async function post(page: ContextHandle, data: AppData, draft: DraftValue, dataReceipts: Hacklet["actions"], owner: string, epoch: number): Promise<PostOutcome> {
  const sameOwner = () => {
    const current = data.session.getSnapshot().value;
    return data.epoch.getSnapshot() === epoch && !!current && current.name === owner;
  };
  try {
    const path = pathOf(page.state.url);
    if (path !== "/submit" && path !== "/r") {
      await page.navigate(`${ORIGIN}/submit`);
      await page.wait({ url: { pattern: "/submit" } }, LOAD_MS);
    }
    // Ready on HN's form, and on the sign-in page HN serves instead while signed out.
    await page.wait({ read: { reader: "ready.submit" } }, LOAD_MS);
    if (await page.read<boolean>({ reader: "signedOut" })) return { kind: "signed-out" };
  } catch {
    return { kind: "failed" };
  }
  if (!sameOwner()) return { kind: "unverified" };
  const identity = await page.read<string | false | null>({ reader: "account" });
  if (identity !== owner) return { kind: "unverified" };
  const key = "submit";
  const previous = await dataReceipts.lookup(owner, key);
  const uncertain = (receipt: { consume(): Promise<unknown> }): PostOutcome => ({
    kind: "unknown",
    acknowledge: async () => {
      if (!sameOwner()) throw new Error("Account changed");
      await receipt.consume();
    },
  });
  const unresolved = previous.find(entry => entry.state !== "rejected" && entry.state !== "superseded");
  if (unresolved) return unresolved.state === "dispatching" ? { kind: "unknown" } : uncertain(unresolved);
  for (const [name, value] of [["title", draft.title.trim()], ["url", draft.url.trim()], ["text", draft.text]] as const) {
    if (!sameOwner()) return { kind: "unverified" };
    const result = await page.invoke("setField", { name, value, account: owner });
    if (result.outcome !== "observed") return /no .* field/.test(result.message ?? "") ? { kind: "signed-out" } : { kind: "failed" };
  }
  if (!sameOwner()) return { kind: "unverified" };
  const grant = await dataReceipts.begin(owner, key, true);
  if (!sameOwner()) {
    await (await grant.finish("reject")).consume();
    return { kind: "unverified" };
  }
  const result = await page.invoke("submit", { account: owner, title: draft.title.trim(), url: draft.url.trim(), text: draft.text },
    { navigates: true, expect: SUBMITTED }).catch(() => ({ outcome: "unknown" as const, code: undefined }));
  if (result.outcome === "observed") {
    const destination = page.state.url;
    const item = pathOf(destination) === "/item" ? pageKey(destination) : null;
    const value = item ? await published(data.feed<never, ItemValue>(FEEDS.item, item), MESSAGE_WAIT_MS) : null;
    const story = value?.head?.story;
    if (sameOwner() && story && story.submitter === owner && story.title === draft.title.trim() &&
        (story.articleUrl ?? "") === draft.url.trim() && destination === page.state.url &&
        new URL(destination).searchParams.get("id") === story.id) {
      const receipt = await grant.finish("confirm");
      return { kind: "accepted", consume: receipt.consume };
    }
    return uncertain(await grant.finish("unknown"));
  }
  const rejected = result.code === "REJECTED" || result.outcome === "failed" || result.outcome === "cancelled";
  const receipt = await grant.finish(rejected ? "reject" : "unknown");
  if (rejected) await receipt.consume();
  if (result.code === "REJECTED") {
    // HN's message, read before the context leaves HN's form again.
    const key = pageKey(page.state.url);
    const form = key ? await published(data.feed<never, SubmitForm>(FEEDS.form, key), MESSAGE_WAIT_MS) : null;
    return { kind: "rejected", error: form?.error ?? null };
  }
  if (result.outcome === "unknown") return uncertain(receipt);
  return { kind: "failed" };
}

/**
 * Signs out with HN's own logout link (the page module's `signOut`), from the page the context
 * shows, or from HN's front page when that page has no top bar. HN's next page showing no account
 * is the evidence.
 */
export async function signOut(hacklet: Hacklet): Promise<boolean> {
  const page = hacklet.context(CONTEXT);
  const expect = { read: { reader: "signedOut" } };
  const attempt = async () => {
    const result = await page.invoke("signOut", undefined, { expect });
    if (result.outcome === "observed") return true;
    if (result.outcome === "unknown" || result.code === "CONTEXT_REPLACED") {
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
