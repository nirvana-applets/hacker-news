import { ORIGIN, validItemId } from "../model.ts";
import { moderate } from "../adapter/moderation.ts";
import { account } from "../adapter/read.ts";

// A revision is relative to the requested transition. Only the inverse website
// control proves the change. A disappearing row or ambiguous link proves nothing.
export function toggleEvidence(doc: Document, args: unknown) {
  const { target, submissionId, attemptId } = (args ?? {}) as Record<string, unknown>;
  if (typeof target !== "string" || doc.location.origin !== ORIGIN) return null;
  const [operation, id, extra] = target.split(":");
  const owner = account(doc);
  if (!owner || extra !== undefined || !validItemId(id)) return null;
  let changed: boolean;
  if (operation === "vote" || operation === "unvote") {
    const visible = (direction: "up" | "un") => {
      const links = doc.querySelectorAll<HTMLAnchorElement>(`a[id="${direction}_${id}"]`);
      if (links.length > 1) throw Error("Ambiguous vote");
      const link = links[0];
      if (!link || link.closest(".nosee,[hidden]") || !link.closest("#hnmain")) return false;
      const url = new URL(link.getAttribute("href") ?? "", doc.location.href);
      const p = url.searchParams;
      return url.origin === ORIGIN && url.pathname === "/vote" && p.getAll("id").length === 1 &&
        p.get("id") === id && p.getAll("how").length === 1 && p.get("how") === direction && !!p.get("auth");
    };
    const up = visible("up");
    const un = visible("un");
    if (up === un) return null;
    changed = operation === "vote" ? un : up;
  } else if (operation === "hide" || operation === "flag" || operation === "unhide") {
    const state = moderate(doc, { id, account: owner, dryRun: true, undo: operation === "unhide" },
      operation === "flag" ? "flag" : "hide");
    if (!("inverse" in state) || state.available === state.inverse) return null;
    changed = state.inverse;
  } else return null;
  return { target, submissionId, attemptId, revision: changed ? "1" : "0", accepted: changed };
}
