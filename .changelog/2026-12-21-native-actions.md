# Guard native votes and account actions

Use the session account, per-action confirmation and the page module's live guards. Store pending identifiers with expected revisions before dispatch and recover by lookup. An independent read must see the signed inverse control before confirming a toggle. Revocation hides stale account state. Moderation and sign-out require their own confirmation.

The isolated emulator fixture reproduced a false positive when an invisible inverse control existed. After correcting the reader, the fixture confirmed an upvote, ignored a repeated confirmation, kept an unchanged unvote uncertain and dropped its review UI on account change. The page tests cover mismatched targets and origins. No live votes, moderation or sign-out. More fixtures are needed for moderation, navigation and process recovery.
