import { itemIdOf, ORIGIN, validItemId } from "../model.ts";
import { account, type CommandResult } from "../adapter/read.ts";

const selector = "table.fatitem form textarea[name=text]";

/** Fill exactly one verified HN editor. A pre-existing different draft belongs to the person. */
export function prepareReply(doc: Document, args: unknown): CommandResult {
  const { parent, account: owner, text } = (args ?? {}) as { parent?: unknown; account?: unknown; text?: unknown };
  const editor = doc.querySelector<HTMLTextAreaElement>(selector);
  const form = editor?.form;
  if (!validItemId(parent) || typeof owner !== "string" || !owner || typeof text !== "string" ||
      !text.trim() || text.length > 10000 || !editor || !form) throw new Error("No matching reply form");
  const matches = () => itemIdOf(doc.location.href) === parent && account(doc) === owner &&
    editor.isConnected && editor.form === form && !editor.disabled && !editor.readOnly &&
    doc.querySelectorAll(selector).length === 1 && form.method === "post" && form.action === ORIGIN + "/comment" &&
    form.querySelectorAll("[name=parent]").length === 1 &&
    form.querySelector<HTMLInputElement>("input[name=parent]")?.value === parent;
  if (!matches() || (editor.value && editor.value !== text)) throw new Error("Reply form changed");
  if (editor.value === text) return { satisfied: true };
  return {
    steps: [{ op: "fill", target: { css: selector }, value: text }],
    guard: target => target === editor && matches() && !editor.value,
    until: () => matches() && editor.value === text,
  };
}
