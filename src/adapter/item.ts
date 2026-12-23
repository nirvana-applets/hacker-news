import { list, one } from "@nirvanacp/moksha/page";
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
 * the applet reads the thread in parts, in page order: each part holds at most `SHOWN_COMMENTS`
 * comments and `THREAD_BYTES` bytes and is published under its own key, so the screen shows one
 * part and loads the next on request. Comments past the last part stay on HN's page (`rest`).
 */
export const SHOWN_COMMENTS = 200;
export const THREAD_BYTES = 190_000;
const COMMENT_ROWS = "tr.athing.comtr";
const encoder = new TextEncoder();

type ThreadEntry = { key: string; value: CommentEntry };

export interface ThreadRead {
  comments: ThreadEntry[];
  rest: RestOfThread | null;
}

export interface ThreadParts {
  /** The comments read, part by part; the first part is there even when empty. */
  parts: ThreadEntry[][];
  /** How many comments the parts hold. */
  total: number;
  rest: RestOfThread | null;
}

/**
 * A thread's comments in parts within the limits, and what stays on HN's page, counted from the
 * last comment read.
 */
export function threadParts(tree: Element, { max = SHOWN_COMMENTS, bytes = THREAD_BYTES, parts: most = 1 } = {}): ThreadParts {
  const rows = [...tree.querySelectorAll(COMMENT_ROWS)];
  const parts: ThreadEntry[][] = [[]];
  const seen = new Set<string>();
  let size = 2;
  let total = 0;
  let last = -1;
  let cut = false;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const value = comment(row);
    if (!value || seen.has(row.id)) continue;
    const entry = { key: row.id, value };
    // As the platform counts a publish: each record's JSON in UTF-8 and a separator.
    const cost = encoder.encode(JSON.stringify(entry)).byteLength + 1;
    let part = parts[parts.length - 1];
    if (part.length >= max || (part.length > 0 && size + cost > bytes)) {
      if (parts.length >= most) { cut = true; break; }
      part = [];
      parts.push(part);
      size = 2;
    }
    // The reader cuts a comment to a record's limit (`fitComment`), far below a part's; only a
    // part smaller than one comment, as in the tests, leaves a comment out.
    if (size + cost > bytes) continue;
    size += cost;
    seen.add(row.id);
    part.push(entry);
    total += 1;
    last = index;
  }
  const left = rows.length - (last + 1);
  return { parts, total, rest: cut && left > 0 ? { count: left, after: last >= 0 ? rows[last].id : null } : null };
}

/** A thread's first part, and what stays on HN's page after it. */
export function threadOf(tree: Element, max = SHOWN_COMMENTS, bytes = THREAD_BYTES): ThreadRead {
  const read = threadParts(tree, { max, bytes, parts: 1 });
  return { comments: read.parts[0], rest: read.rest };
}

/** Scrolls HN's page to an element, before the website shows it. */
function scrollTo(target: Element | null | undefined): CommandResult {
  const view = target?.ownerDocument?.defaultView;
  if (!target || !view) return { satisfied: true };
  const to = Math.max(0, Math.round(target.getBoundingClientRect().top + view.scrollY));
  return { steps: [{ op: "scroll", to: { y: to } }], until: doc => Math.abs((doc.defaultView?.scrollY ?? 0) - to) < 80, deadlineMs: 3_000 };
}

/**
 * Scrolls HN's page to a comment row, before the website shows it: a comment too long for the
 * applet is read there. Any HN page that lists the comment has its row.
 */
export function showComment(doc: Document, args: unknown): CommandResult {
  const { id } = (args ?? {}) as { id?: unknown };
  if (!validItemId(id)) throw new Error("showComment needs { id: item id }");
  return scrollTo(doc.querySelector(`tr.athing[id="${id}"]`));
}

/** HN's comment box on an item page. HN's `/reply` page only answers comments, not stories. */
const commentForm = (table: Element | null) => table?.querySelector("form[action='comment'], form[action='/comment']");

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
