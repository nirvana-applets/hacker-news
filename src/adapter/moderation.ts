import type { CommandSteps } from "@nirvanacp/moksha/page";
import { ORIGIN, validItemId, validUserName } from "../model.ts";

type Operation = "hide" | "flag";

/** Match only HN's own signed control, in the subtext belonging to this exact story. */
function linkFor(row: Element, operation: Operation, undo = false) {
  const scope = row.nextElementSibling?.querySelector(".subtext");
  if (!scope) return null;
  const action = undo ? "un" + operation : operation;
  const links = [...scope.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(link => {
    if (link.textContent?.trim().replace("-", "") !== action || link.closest(".nosee,[hidden]")) return false;
    try {
      const url = new URL(link.getAttribute("href")!, row.ownerDocument.location.href);
      const reverse = url.searchParams.getAll("un");
      const direction = reverse.length === 0 ? url.pathname === "/" + action
        : undo && reverse.length === 1 && reverse[0] === "t" && url.pathname === "/" + operation;
      return url.origin === ORIGIN && direction && !!url.searchParams.get("auth")
        && url.searchParams.getAll("id").length === 1 && url.searchParams.get("id") === row.id;
    } catch { return false; }
  });
  return links.length === 1 ? links[0] : null;
}

export function moderationControls(row: Element) {
  return {
    ...(linkFor(row, "hide") && { canHide: true }),
    ...(linkFor(row, "hide", true) && { canUnhide: true }),
    ...(linkFor(row, "flag") && { canFlag: true }),
  };
}

export function moderate(doc: Document, args: unknown, operation: Operation): CommandSteps | { available: boolean; inverse: boolean } {
  const { id, account, receipt, dryRun, undo } = (args ?? {}) as Record<string, unknown>;
  if (!validItemId(id) || !validUserName(account) || (undo !== false && !(undo === true && operation === "hide"))) {
    throw new Error("Invalid story action.");
  }
  const rowSelector = 'tr.athing.submission[id="' + id + '"]';
  const current = () => {
    const rows = doc.querySelectorAll(rowSelector);
    const accounts = doc.querySelectorAll("#me");
    if (doc.location.origin !== ORIGIN || accounts.length !== 1 || accounts[0].textContent?.trim() !== account ||
        rows.length !== 1 || !rows[0].closest("#hnmain")) return null;
    return rows[0];
  };
  const row = current();
  if (!row) throw new Error("Story or account changed.");
  const link = linkFor(row, operation, undo);
  if (dryRun === true) return { available: !!link, inverse: !!linkFor(row, operation, !undo) };
  if (!link || typeof receipt !== "string" || !receipt) throw new Error("No verified control for this story.");
  const selector = rowSelector + " + tr .subtext a[href]";
  const index = [...doc.querySelectorAll(selector)].indexOf(link);
  if (index < 0) throw new Error("Story control changed.");
  const href = link.getAttribute("href");
  return {
    steps: [{ op: "click", target: { css: selector, nth: index } }],
    guard: target => target === link && link.isConnected && current() === row && linkFor(row, operation, undo) === link
      && link.getAttribute("href") === href,
    until: () => current() !== row || linkFor(row, operation, undo) !== link,
    deadlineMs: 4500,
  };
}
