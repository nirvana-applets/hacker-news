import { definePageModule } from "@nirvanacp/moksha/page";
import { accountProfile } from "./adapter/account.ts";
import { more, stories } from "./adapter/feed.ts";
import { sections } from "./adapter/info.ts";
import { head, itemComments, rest } from "./adapter/item.ts";
import { form } from "./adapter/submit.ts";
import { profile } from "./adapter/user.ts";
import shipped from "./page/module.ts";

export { accountEvidence } from "./page/module.ts";

/**
 * The shipped page module (`src/page/module.ts`) plus the adapter's DOM readers, for the adapter
 * tests only: the applet does not ship this file, and its screens read the feeds `start` publishes.
 */
export default definePageModule({
  start: shipped.start,
  commands: shipped.commands,
  readers: {
    ...shipped.readers,
    stories,
    more,
    story: head,
    "item.comments": itemComments,
    rest,
    profile,
    sections,
    form,
    "account.profile": accountProfile,
  },
});
