import { moderationControls } from "./moderation.ts";
import { FEED_RECORD_BYTES_MAX, type CommandSteps } from "@nirvanacp/moksha/page";
import { hostOf, itemIdOf, ORIGIN, safeUrl, validItemId, type CommentEntry, type MoreLink, type Story, type TextPart } from "../model.ts";

/**
 * Reading helpers shared by the readers. Each one reads only the element it is given and its
 * descendants, which keeps list reads inside the item and extent the page agent watches.
 * Nothing here uses DOM globals, so the tests run them on a parsed fixture in Node.
 */

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

/** Collapses whitespace and bounds the length of website text. */
export function clean(value: string | null | undefined, limit = 300): string {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, limit);
}

/** An item's age as HN writes it, with "0 minutes ago" (and seconds) said as "just now". */
export function ageText(value: string | null | undefined): string | null {
  const age = clean(value, 40);
  if (!age) return null;
  return /^(0 minutes?|\d+ seconds?) ago$/.test(age) ? "just now" : age;
}

/** The URL of the page a node belongs to; HN links are relative to it. */
function baseOf(node: Node): string {
  return node.ownerDocument?.location?.href ?? `${ORIGIN}/`;
}

/** An element's link as an absolute http(s) URL, or null. */
export function hrefOf(element: Element): string | null {
  const href = element.getAttribute("href");
  return href ? safeUrl(href, baseOf(element)) : null;
}

/**
 * The user named in an item's header. HN marks the link with `.hnuser` on some pages and not on
 * others, so the `user?id=` link is the stable signal.
 */
const userOf = (head: Element | null) =>
  clean((head?.querySelector(".hnuser") ?? head?.querySelector("a[href^='user?id=']"))?.textContent, 64) || null;

/** Positive evidence for every HN page: the document is parsed and HN's layout table exists. */
export const hnPage = (doc: Document) => doc.readyState !== "loading" && doc.querySelector("#hnmain") !== null;

/** HN's bare answer for a missing item or user: no layout table, only "No such item." or "No such user." */
export const missingPage = (doc: Document) =>
  doc.readyState !== "loading" && doc.querySelector("#hnmain") === null && /^No such /.test(doc.body?.textContent?.trim() ?? "");

/** An item or profile page is ready: HN's layout, or its bare "No such" answer. */
export const entityPage = (doc: Document) => hnPage(doc) || missingPage(doc);

/**
 * HN's login form: the `/login` page, and the bare page HN serves instead of a page that needs the
 * account (Submit, Hidden, Upvoted) once the session has ended. Only a signed-out page shows it.
 * HN's form has no `action`: it posts back to its own URL, so a posted form holding both the
 * account and the password field is the evidence.
 */
export const loginForm = (doc: Document) =>
  [...doc.querySelectorAll("form[method='post'] input[name='pw']")].some(pw => pw.closest("form")?.querySelector("input[name='acct']") != null);

/** The signed-in account: HN's `#me` link in the top bar, or null when signed out. */
export const account = (doc: Document) => clean(doc.querySelector("#me")?.textContent, 64) || null;

/** HN's allowed formatting as text runs. Scripts, styles and form fields are skipped. */
export function richText(node: Node | null, limit = 12_000): TextPart[] {
  const parts: TextPart[] = [];
  let length = 0;
  const walk = (current: Node, format: Omit<TextPart, "text">) => {
    if (length >= limit) return;
    if (current.nodeType === TEXT_NODE) {
      const text = (current.textContent ?? "").slice(0, limit - length);
      length += text.length;
      if (text) parts.push({ text, ...format });
      return;
    }
    if (current.nodeType !== ELEMENT_NODE) return;
    const element = current as Element;
    if (element.matches("script,style,input,textarea,select,button,noscript,form,img,.reply,.pagetop")) return;
    const next = { ...format };
    if (element.tagName === "A") {
      const href = hrefOf(element);
      if (href) next.href = href;
    }
    if (element.matches("b,strong")) next.strong = true;
    if (element.matches("i,em")) next.em = true;
    if (element.matches("code,pre")) next.code = true;
    if (element.matches("p,br,pre,li,tr,h1,h2,h3") && length > 0) {
      parts.push({ text: "\n\n" });
      length += 2;
    }
    for (const child of element.childNodes) walk(child, next);
  };
  if (node) walk(node, {});
  return parts;
}

/**
 * Text runs with the web addresses HN left as plain text turned into links, as on a profile's
 * About, where HN links nothing. Trailing punctuation stays text.
 */
export function linkify(parts: TextPart[]): TextPart[] {
  return parts.flatMap(part => {
    if (part.href) return [part];
    const out: TextPart[] = [];
    let at = 0;
    for (const match of part.text.matchAll(/https?:\/\/[^\s<>"]+/g)) {
      const raw = match[0].replace(/[.,;:!?)\]'"]+$/, "");
      const href = safeUrl(raw);
      if (!href) continue;
      const start = match.index!;
      if (start > at) out.push({ ...part, text: part.text.slice(at, start) });
      out.push({ ...part, text: raw, href });
      at = start + raw.length;
    }
    if (at < part.text.length) out.push({ ...part, text: part.text.slice(at) });
    return out.length > 0 ? out : [part];
  });
}

/**
 * Vote state of an item from the nodes that hold its arrows. HN hides the upvote arrow with
 * `nosee` once the account voted and adds an `unvote` link (`#un_<id>`).
 */
function voteState(id: string, ...holders: (Element | null | undefined)[]) {
  const find = (prefix: string) => {
    for (const holder of holders) {
      const found = holder?.querySelector(`[id="${prefix}_${id}"]`);
      if (found) return found;
    }
    return null;
  };
  const up = find("up");
  const undo = find("un");
  const voted = up?.classList.contains("nosee") === true || (!!undo && !undo.closest(".nosee,[hidden]"));
  return { canVote: up !== null && !voted, voted };
}

/** A story row (`tr.athing.submission`) and the subtext row after it, which is its extent. */
export function story(row: Element): Story | null {
  if (!validItemId(row.id)) return null;
  const link = row.querySelector(".titleline > a");
  const title = clean(link?.textContent, 400);
  if (!link || !title) return null;
  const href = hrefOf(link);
  const sub = row.nextElementSibling?.querySelector(".subtext") ?? null;
  const commentsLink = [...(sub?.querySelectorAll("a[href^='item?id=']") ?? [])]
    .reverse().find(a => /comment|discuss/i.test(a.textContent ?? ""));
  const articleUrl = href && itemIdOf(href) !== row.id ? href : null;
  return {
    id: row.id,
    title,
    articleUrl,
    // Exactly HN's site text, path segment included; the bare host only where HN shows none.
    domain: clean(row.querySelector(".sitestr")?.textContent, 120) || hostOf(articleUrl),
    submitter: userOf(sub),
    score: clean(sub?.querySelector(".score")?.textContent, 40) || null,
    age: ageText(sub?.querySelector(".age")?.textContent),
    comments: commentsLink ? clean(commentsLink.textContent, 40) : null,
    rank: clean(row.querySelector(".rank")?.textContent, 8).replace(/\.$/, "") || null,
    ...voteState(row.id, row, sub),
    ...moderationControls(row),
  };
}

/** The id a "parent" link points to: `#123` inside a thread, `item?id=123` on a comment's own page. */
function parentOf(row: Element): string | null {
  const link = [...row.querySelectorAll(".navs a[href]")].find(a => clean(a.textContent, 20) === "parent");
  const href = link?.getAttribute("href") ?? "";
  const id = href.startsWith("#") ? href.slice(1) : (itemIdOf(safeUrl(href, baseOf(row)) ?? "") ?? "");
  return validItemId(id) ? id : null;
}

/** The characters of a comment's text the applet reads. */
export const COMMENT_TEXT_MAX = 8_000;

/**
 * The bytes one comment record may take: the platform drops a record whose JSON (key and data)
 * passes `FEED_RECORD_BYTES_MAX`, and a little room stays for the key and the encoding.
 */
export const COMMENT_BYTES_MAX = FEED_RECORD_BYTES_MAX - 1_000;

const encoder = new TextEncoder();
const bytesOf = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;

/** The first `count` characters of a text, without splitting a surrogate pair. */
function head(text: string, count: number) {
  const code = text.charCodeAt(count - 1);
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? count - 1 : count);
}

/** Text runs cut to `max` characters in all. */
function cutText(parts: TextPart[], max: number): TextPart[] {
  const kept: TextPart[] = [];
  let room = max;
  for (const part of parts) {
    if (room <= 0) break;
    const text = part.text.length > room ? head(part.text, room) : part.text;
    if (text) kept.push({ ...part, text });
    room -= part.text.length;
  }
  return kept;
}

/**
 * A comment whose record fits `bytes`: the comment as it is, or the start of its text that fits,
 * marked `tooLong`. As the platform counts a record: its key and data as JSON, in UTF-8.
 */
export function fitComment(entry: CommentEntry, bytes = COMMENT_BYTES_MAX): CommentEntry {
  // A UTF-16 unit is at most 3 bytes in UTF-8, so most comments fit without being encoded.
  const json = JSON.stringify({ key: entry.id, data: entry });
  if (json.length * 3 <= bytes || encoder.encode(json).byteLength <= bytes) return entry;
  const shell: CommentEntry = { ...entry, parts: [], tooLong: true };
  let room = bytes - bytesOf({ key: entry.id, data: shell });
  const parts: TextPart[] = [];
  for (const part of entry.parts) {
    // Each run costs its JSON and a comma.
    const cost = bytesOf(part) + 1;
    if (cost <= room) { parts.push(part); room -= cost; continue; }
    // The run that does not fit keeps the longest start of its text that does.
    const base = bytesOf({ ...part, text: "" }) + 1;
    let low = 0, high = part.text.length;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (base + bytesOf(head(part.text, middle)) - 2 <= room) low = middle;
      else high = middle - 1;
    }
    const text = head(part.text, low);
    if (text) parts.push({ ...part, text });
    break;
  }
  return { ...shell, parts };
}

/**
 * A comment row (`tr.athing.comtr` in a thread, `tr.athing` at the head of a comment's page).
 * `links` keeps the head's navigation links; thread rows leave them out to keep pages small,
 * since `parent` already carries the one link a thread needs.
 */
export function comment(row: Element, { links = false } = {}): CommentEntry | null {
  if (!validItemId(row.id)) return null;
  const body = row.querySelector(".comment");
  if (!body) return null;
  const text = body.querySelector(".commtext");
  const onStory = row.querySelector(".onstory a[href]");
  const storyId = onStory ? itemIdOf(hrefOf(onStory) ?? "") : null;
  // One character past the limit tells a text the limit cut from one that just fits.
  const read = text ? richText(text, COMMENT_TEXT_MAX + 1) : [{ text: clean(body.textContent, 100) || "[no text]" }];
  const cut = read.reduce((length, part) => length + part.text.length, 0) > COMMENT_TEXT_MAX;
  return fitComment({
    id: row.id,
    author: userOf(row.querySelector(".comhead")),
    age: ageText(row.querySelector(".age")?.textContent),
    depth: Math.min(20, Math.max(0, Number(row.querySelector(".ind")?.getAttribute("indent") ?? 0) || 0)),
    parent: parentOf(row),
    parts: cut ? cutText(read, COMMENT_TEXT_MAX) : read,
    ...(cut ? { tooLong: true } : {}),
    onStory: storyId ? { id: storyId, title: clean(onStory!.getAttribute("title") || onStory!.textContent, 400) } : null,
    links: links ? [...row.querySelectorAll(".navs a[href]")].flatMap(a => {
      const label = clean(a.textContent, 20);
      const url = hrefOf(a);
      return url && label && !a.classList.contains("togg") && a.closest(".onstory") === null ? [{ label, url }] : [];
    }).slice(0, 6) : [],
    canReply: body.querySelector(".reply a[href^='reply?id=']") !== null,
    ...voteState(row.id, row),
  });
}

/** HN's "More" link. Its URL carries no token: it is the next page of the list or thread. */
export function moreLink(link: Element): MoreLink | null {
  const url = hrefOf(link);
  return url ? { url } : null;
}

/** What a command returns: steps for the page agent, or `satisfied` when the page already shows the wanted state. */
export type CommandResult = CommandSteps | { satisfied: true };

/**
 * The `setVoted` command for an item in `doc`. It does nothing when the page already shows the
 * wanted state, else clicks HN's own arrow or unvote link, which carries the account's vote
 * token, so the token never leaves the page. The page showing the new state is the evidence.
 */
export function setVoted(doc: Document, args: unknown): CommandResult {
  const { id, voted } = (args ?? {}) as { id?: unknown; voted?: unknown };
  if (typeof voted !== "boolean") throw new Error("setVoted needs { id, voted: boolean }");
  if (typeof id !== "string" || !validItemId(id)) throw new Error("Not a Hacker News item");
  const shows = (d: Document) => voteState(id, d.documentElement).voted;
  if (shows(doc) === voted) return { satisfied: true };
  const link = `[id="${voted ? "up" : "un"}_${id}"]`;
  if (!doc.querySelector(link)) throw new Error(voted ? "This item cannot be upvoted here" : "This vote cannot be undone here");
  return { steps: [{ op: "click", target: { css: link } }], until: d => shows(d) === voted };
}
