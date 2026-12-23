import type { CommandSteps } from "@nirvanacp/moksha/page";
import { ORIGIN, TITLE_LIMIT, itemIdOf, validItemId } from "../model.ts";
import { account } from "../adapter/read.ts";
import { FORM } from "../adapter/submit.ts";

const fields = ["title", "url", "text"] as const;
type Field = typeof fields[number];

function editor(doc: Document) {
  const form = doc.querySelector<HTMLFormElement>(FORM);
  if (!form || doc.location.origin !== ORIGIN || doc.location.pathname !== "/submit" ||
      doc.querySelectorAll(FORM).length !== 1 || form.action !== ORIGIN + "/r" || form.method !== "post") return null;
  return form;
}

function field(form: HTMLFormElement, name: Field) {
  const nodes = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[name="${name}"]`);
  const node = nodes[0];
  if (nodes.length !== 1 || node.form !== form || node.disabled || node.readOnly ||
      !["text", "url", "textarea"].includes(node.type)) throw Error("Form changed");
  return node;
}

export function preparePost(doc: Document, args: Record<string, string>): CommandSteps {
  const form = editor(doc);
  if (!form || !args.account || account(doc) !== args.account || fields.some(name => typeof args[name] !== "string") ||
      !args.title.trim() || args.title.length > TITLE_LIMIT || args.text.length > 10000) throw Error("Review your post");
  if (args.url) {
    const url = new URL(args.url);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw Error("Invalid URL");
  }
  const changes = fields.filter(name => {
    const current = field(form, name).value;
    if (current && current !== args[name]) throw Error("Previous draft exists");
    return current !== args[name];
  });
  if (!changes.length) throw Error("Already prepared");
  const current = () => editor(doc) === form && account(doc) === args.account;
  return {
    steps: changes.map(name => ({ op: "fill", target: { css: FORM + " [name=" + name + "]" }, value: args[name] })),
    guard: (target, index) => current() && target === field(form, changes[index]) && !field(form, changes[index]).value,
    until: () => current() && fields.every(name => field(form, name).value === args[name]),
  };
}

// The command already checks exact text in its completion condition. Re-read
// the correct form independently without putting its text in a receipt.
export function formEvidence(doc: Document, args: unknown) {
  const { target, submissionId, attemptId } = (args ?? {}) as Record<string, unknown>;
  if (typeof target !== "string" || doc.location.origin !== ORIGIN || !account(doc)) return null;
  let filled: boolean;
  if (target === "post") {
    const form = editor(doc);
    if (!form) return null;
    filled = !!field(form, "title").value.trim();
  } else {
    const parent = target.slice(6);
    if (!target.startsWith("reply:") || !validItemId(parent) || itemIdOf(doc.location.href) !== parent) return null;
    const nodes = doc.querySelectorAll<HTMLTextAreaElement>("table.fatitem form textarea[name=text]");
    const form = nodes[0]?.form;
    if (nodes.length !== 1 || form?.action !== ORIGIN + "/comment" || form.method !== "post" ||
        form.closest("table.fatitem")?.querySelector("tr.athing")?.id !== parent) return null;
    filled = !!nodes[0].value.trim();
  }
  return { target, submissionId, attemptId, revision: filled ? "1" : "0", accepted: filled };
}
