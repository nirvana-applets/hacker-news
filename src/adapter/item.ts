import { list, one } from "@nirvanacp/sdk/page";
import { validItemId, type CommentEntry, type ItemHead, type RestOfThread } from "../model.ts";
import { comment, richText, story, type CommandResult } from "./read.ts";

/** The item at the top of `/item?id=`: a story with its text, or a comment on its own page. */
function itemHead(table: Element): ItemHead {
  const row = table.querySelector("tr.athing");
  const head = row?.matches(".submission") ? story(row) : null;
  return {
    story: head,
    comment: row && !head ? comment(row, { links: true }) : null,
    text: richText(table.querySelector(".toptext")),
    canComment: commentForm(table)?.querySelector("textarea") != null,
  };
}

/**
 * Comments read into the applet. HN puts a whole thread on one page, and a busy thread's text
 * passes the platform's publish limit (200,000 bytes, records past it dropped from the end), so
 * the applet reads comments in page order while they stay within `SHOWN_COMMENTS` and
 * `THREAD_BYTES`; the comments after the last one read stay on HN's page (`rest`).
 */
export const SHOWN_COMMENTS = 200;
export const THREAD_BYTES = 190_000;
const COMMENT_ROWS = "tr.athing.comtr";
const encoder = new TextEncoder();

export interface ThreadRead {
  comments: { key: string; value: CommentEntry }[];
  rest: RestOfThread | null;
}

/** A thread's comments within the limits, and what stays on HN's page, counted from the last comment read. */
export function threadOf(tree: Element, max = SHOWN_COMMENTS, bytes = THREAD_BYTES): ThreadRead {
  const rows = [...tree.querySelectorAll(COMMENT_ROWS)];
  const comments: ThreadRead["comments"] = [];
  const seen = new Set<string>();
  let size = 2;
  let last = -1;
  let cut = false;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const value = comment(row);
    if (!value || seen.has(row.id)) continue;
    const entry = { key: row.id, value };
    // As the platform counts a publish: each record's JSON in UTF-8 and a separator.
    const cost = encoder.encode(JSON.stringify(entry)).byteLength + 1;
    if (comments.length >= max || size + cost > bytes) { cut = true; break; }
    size += cost;
    seen.add(row.id);
    comments.push(entry);
    last = index;
  }
  const left = rows.length - (last + 1);
  return { comments, rest: cut && left > 0 ? { count: left, after: last >= 0 ? rows[last].id : null } : null };
}

/** Scrolls HN's page to an element, before the website shows it. */
function scrollTo(target: Element | null | undefined): CommandResult {
  const view = target?.ownerDocument?.defaultView;
  if (!target || !view) return { satisfied: true };
  const to = Math.max(0, Math.round(target.getBoundingClientRect().top + view.scrollY));
  return { steps: [{ op: "scroll", to: { y: to } }], until: doc => Math.abs((doc.defaultView?.scrollY ?? 0) - to) < 80, deadlineMs: 3_000 };
}

/** HN's comment box on an item page. HN's `/reply` page only answers comments, not stories. */
const commentForm = (table: Element | null) => table?.querySelector("form[action='comment']");

/**
 * An item page. HN renders the thread flat: each comment row carries its depth in
 * `td.ind[indent]`, and its parent through the "parent" link, so the foreground rebuilds the tree.
 */
export const head = one({ root: "table.fatitem", read: itemHead });

export const itemComments = list({
  root: "table.comment-tree",
  items: `${COMMENT_ROWS}:nth-child(-n+${SHOWN_COMMENTS})`,
  key: row => row.id,
  read: row => comment(row),
  more: "a.morelink",
});

export const rest = one({ root: "table.comment-tree", read: tree => threadOf(tree).rest });

/** Scrolls HN's page to its comment box. */
export const showCommentForm = (doc: Document) => scrollTo(commentForm(doc.querySelector("table.fatitem")));

/**
 * Scrolls HN's page to the first comment the applet left out: the one after the comment `after`
 * names, or the first comment when it read none.
 */
export function showRest(doc: Document, args: unknown): CommandResult {
  const { after = null } = (args ?? {}) as { after?: unknown };
  if (after !== null && (typeof after !== "string" || !validItemId(after))) throw new Error("showRest needs { after: item id or null }");
  const rows = [...(doc.querySelector("table.comment-tree")?.querySelectorAll(COMMENT_ROWS) ?? [])];
  const index = after === null ? 0 : rows.findIndex(row => row.id === after) + 1;
  return scrollTo(index > 0 || after === null ? rows[index] : null);
}
