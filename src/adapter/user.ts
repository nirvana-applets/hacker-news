import { one } from "@nirvanacp/moksha/page";
import { clean, linkify, richText } from "./read.ts";
import type { TextPart, UserData } from "../model.ts";

/** The About text in the account's own edit form, as HN stores it. */
const ownText = (draft: Element): TextPart[] => {
  const text = (draft.textContent ?? "").trim().slice(0, 6_000);
  return text ? [{ text }] : [];
};

/** A profile (`/user?id=`): a two-column table of labels such as "user:", "karma:" and "about:". */
function profileOf(box: Element): UserData | null {
  const cells = new Map<string, Element>();
  for (const row of box.querySelectorAll("tr")) {
    const [label, value] = row.querySelectorAll(":scope > td");
    const name = clean(label?.textContent, 20).replace(/:$/, "").toLowerCase();
    if (name && value && !cells.has(name)) cells.set(name, value);
  }
  const name = clean(cells.get("user")?.textContent, 64);
  if (!name) return null;
  // On the signed-in account's own page the About cell is an edit form: a text box and a "help" link.
  const about = cells.get("about") ?? null;
  const draft = about?.querySelector("textarea");
  return {
    name,
    created: clean(cells.get("created")?.textContent, 40) || null,
    karma: clean(cells.get("karma")?.textContent, 20) || null,
    about: linkify(draft ? ownText(draft) : richText(about, 6_000)),
  };
}

export const profile = one({ root: "#bigbox", read: profileOf });
