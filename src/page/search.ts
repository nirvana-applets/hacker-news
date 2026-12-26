import { readBatch, type PageRecordInput, type PageRuntime } from "@nirvanacp/moksha/page";
import { hit, searchMore, total } from "../adapter/search.ts";
import { clean, richText } from "../adapter/read.ts";
import { hostOf, searchOf, searchUrl, safeUrl, validItemId, validUserName, type SearchHit } from "../model.ts";
import { FEEDS, searchKey, type SearchMeta } from "../shared/feeds.ts";

/**
 * HN's search site draws its results from Algolia's JSON. The module copies those responses
 * (`net.tap`) and publishes them; when no response arrives within `TAP_WAIT_MS` of a search, or
 * the engine cannot tap, it reads the drawn results instead with the adapter's `hit`.
 */
export const TAP_PATTERNS = ["/1/indexes/"];
const TAP_WAIT_MS = 450;

interface AlgoliaHit {
  objectID?: unknown;
  title?: unknown;
  story_text?: unknown;
  url?: unknown;
  author?: unknown;
  points?: unknown;
  num_comments?: unknown;
  created_at_i?: unknown;
  comment_text?: unknown;
  story_id?: unknown;
  story_title?: unknown;
  parent_id?: unknown;
  _highlightResult?: { comment_text?: { value?: unknown } };
}

interface AlgoliaResult { processingTimeMS?: unknown; index?: unknown; params?: unknown; hits?: unknown; nbHits?: unknown; page?: unknown; nbPages?: unknown; query?: unknown }

const text = (value: unknown, limit: number) => (typeof value === "string" ? clean(value, limit) : "");
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "3 hours ago", as the search site writes a result's age. */
export function ageOf(seconds: unknown, now = Date.now()): string | null {
  const at = count(seconds);
  if (at === null) return null;
  const elapsed = Math.max(0, Math.floor(now / 1000) - at);
  const units: [number, string][] = [[31_536_000, "year"], [2_592_000, "month"], [86_400, "day"], [3_600, "hour"], [60, "minute"]];
  for (const [size, word] of units) if (elapsed >= size) return `${plural(Math.floor(elapsed / size), word)} ago`;
  return "just now";
}

/** A comment's HTML as text runs, parsed into a template's inert content so nothing in it runs or loads. */
function partsOf(html: string, doc: Document) {
  const template = doc.createElement("template");
  template.innerHTML = html.slice(0, 40_000);
  // A box in the template's own inert document, since the text walk starts at an element.
  const box = template.content.ownerDocument.createElement("div");
  box.append(template.content);
  return richText(box, 8_000);
}

/** One Algolia hit as the hit the screens render, or null when it names no HN item. */
export function hitOf(raw: AlgoliaHit, doc: Document, now = Date.now()): SearchHit | null {
  const id = typeof raw.objectID === "string" ? raw.objectID : null;
  if (!validItemId(id)) return null;
  const author = validUserName(raw.author) ? raw.author : null;
  const age = ageOf(raw.created_at_i, now);
  if (typeof raw.comment_text === "string") {
    const highlighted = raw._highlightResult?.comment_text?.value;
    const parts = partsOf(typeof highlighted === "string" ? highlighted : raw.comment_text, doc);
    if (!parts.length) return null;
    const storyId = count(raw.story_id);
    const parentId = count(raw.parent_id);
    const parent = parentId !== null && parentId !== storyId && validItemId(String(parentId)) ? String(parentId) : null;
    return {
      kind: "comment",
      comment: {
        id, author, age, depth: 0, parent, parts,
        onStory: storyId !== null && validItemId(String(storyId)) ? { id: String(storyId), title: text(raw.story_title, 400) } : null,
        links: parent ? [{ label: "parent", url: `https://news.ycombinator.com/item?id=${parent}` }] : [],
        canReply: false, canVote: false, voted: false,
      },
    };
  }
  const title = text(raw.title, 400);
  if (!title) return null;
  const articleUrl = typeof raw.url === "string" && raw.url ? safeUrl(raw.url) : null;
  const points = count(raw.points);
  const comments = count(raw.num_comments);
  return {
    kind: "story",
    story: {
      excerpt: typeof raw.story_text === "string"
        ? clean(partsOf(raw.story_text, doc).map(part => part.text).join(" "), 220) : undefined,
      id, title, articleUrl, domain: hostOf(articleUrl), submitter: author,
      score: points === null ? null : plural(points, "point"), age,
      comments: comments === null ? null : plural(comments, "comment"),
      rank: null, canVote: false, voted: false,
    },
  };
}

const hitKey = (found: SearchHit) => (found.kind === "story" ? found.story.id : found.comment.id);

function publish(page: PageRuntime, key: string, hits: SearchHit[], meta: SearchMeta) {
  const seen = new Set<string>();
  const records: PageRecordInput[] = [];
  for (const found of hits) {
    const id = hitKey(found);
    if (seen.has(id)) continue;
    seen.add(id);
    records.push({ key: id, value: found });
  }
  page.feed(FEEDS.hits, key).publish(records, { complete: meta.more === null });
  page.feed(FEEDS.results, key).set(meta);
}

/** The first result of a response that holds hits: a single query's body, or a multi-query body. */
function resultOf(body: string): AlgoliaResult | null {
  let json: unknown;
  try { json = JSON.parse(body); } catch { return null; }
  const candidates = (json as { results?: unknown })?.results;
  const list = Array.isArray(candidates) ? candidates : [json];
  return (list.find(entry => Array.isArray((entry as AlgoliaResult)?.hits)) as AlgoliaResult | undefined) ?? null;
}

/**
 * Publishes search results: from tapped responses while they come, and from the drawn page when
 * none came for the search in the URL within `TAP_WAIT_MS`.
 */
export function startSearch(page: PageRuntime) {
  const doc = page.document;
  // Responses and markup are both accepted only for the original document key.
  let filled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let observer: MutationObserver | null = null;
  const batch = readBatch(readDom);

  const current = () => searchOf(page.location.href);
  const currentKey = () => {
    const search = current();
    return search ? searchKey(search) : null;
  };
  const documentKey = currentKey();
  /** Responses come through the tap, so the drawn page is no longer read. */
  const stopObserving = () => {
    observer?.disconnect();
    observer = null;
    batch.cancel();
  };

  page.net.tap(TAP_PATTERNS, response => {
    if (response.status !== 200) return;
    const result = resultOf(response.body);
    const search = current();
    if (!result || !search || searchKey(search) !== documentKey) return;
    // These filters require the website's rendered answer. Relative dates
    // cannot be attributed by the response's absolute timestamp alone.
    if (search.dateRange !== "all" || !["story", "comment"].includes(search.type)) return;
    // Never infer a late reply's filters from the current route. If Algolia
    // omits attribution, leave the DOM reader in charge.
    const query = result.query;
    const pageNumber = count(result.page);
    if (query !== search.query || pageNumber !== search.page || typeof result.params !== "string") return;
    const params = new URLSearchParams(result.params);
    if (params.has("numericFilters")) return;
    const tags = (params.get("tags") ?? params.get("tagFilters") ?? "").split(/[^a-z]+/);
    if (!tags.includes(search.type) || tags.includes(search.type === "story" ? "comment" : "story")) return;
    const index = result.index ?? response.url.match(/\/indexes\/([^/]+)\/query(?:\?|$)/)?.[1];
    if (index !== (search.sort === "byDate" ? "Item_production_sort_by_date" : "Item_production")) return;
    const key = searchKey(search);
    const now = Date.now();
    const hits = (result.hits as AlgoliaHit[]).flatMap(raw => {
      const found = raw && typeof raw === "object" ? hitOf(raw, doc, now) : null;
      return found ? [found] : [];
    });
    const n = count(result.nbHits);
    const pages = count(result.nbPages);
    const next = pages !== null && pageNumber + 1 < pages ? searchUrl({ ...search, page: pageNumber + 1 }) : null;
    if (!hits.length && n !== 0) return;
    const ms = count(result.processingTimeMS);
    publish(page, key, hits, {
      pages: pages ?? undefined,
      timing: ms === null ? undefined : `${ms / 1000} seconds`,
      total: n === null ? null : `${n.toLocaleString("en-US")} result${n === 1 ? "" : "s"}`,
      more: next ? { url: next } : null,
    });
    filled = true;
    clearTimeout(timer);
    stopObserving();
  });

  /** Reads the drawn results of the search in the URL, unless a response already filled it. */
  function readDom() {
    const key = currentKey();
    if (!key || filled || key !== documentKey) return;
    // A same-document transition can leave old markup in place. Only trust
    // a fresh document for the original key, with a matching visible input.
    const input = doc.querySelector<HTMLInputElement>(".SearchInput input, input.SearchInput, input[type=search]");
    if (input && input.value.trim() !== current()?.query.trim()) return;
    const shows = doc.querySelector(".SearchResults article.Story, .SearchResults .NoResults");
    if (!shows) return;
    const hits = [...doc.querySelectorAll(".SearchResults article.Story")].flatMap(article => {
      const found = hit(article);
      return found ? [found] : [];
    });
    if (!hits.length && !doc.querySelector(".SearchResults .NoResults")) return;
    const meta = doc.querySelector(".SearchFilters_meta");
    const pagination = doc.querySelector(".Pagination");
    // The DOM exposes a moving window of page numbers, not a total.
    const numbers = [...(pagination?.querySelectorAll("button") ?? [])]
      .map(button => Number(button.textContent)).filter(n => Number.isSafeInteger(n) && n > 0);
    publish(page, key, hits, {
      pages: numbers.length ? Math.max(...numbers) : undefined,
      timing: meta?.textContent?.match(/\(([\d.]+ seconds?)\)/)?.[1],
      total: meta ? total.read(meta) : null,
      more: pagination ? searchMore.read(pagination) : null,
    });
  }

  /** From now on the drawn results publish as they change, until a response fills the search. */
  function fallBack() {
    const key = currentKey();
    if (!key || key !== documentKey || filled) return;
    readDom();
    if (observer || !doc.body) return;
    observer = new MutationObserver(batch.schedule);
    observer.observe(doc, { childList: true, subtree: true, characterData: true });
  }

  page.onDocument(() => {
    clearTimeout(timer);
    stopObserving();
    // An early network response can arrive before the document is ready.
    if (filled || !documentKey || currentKey() !== documentKey) return;
    if (!page.net.supported) fallBack();
    else timer = setTimeout(fallBack, TAP_WAIT_MS);
  });
}
