# Restore Search visits and Reader position

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Search keeps a separate list position for each visit. Forward navigation starts at the top even for a previously visited page. Back restores the prior visit. Search waits for the total and hits before binding that position. The last 24 visits survive activity recreation with one copy of the search criteria.

Reader saves only its offset alongside each item route. After a stop it reloads the post and voting state, shows loading while waiting, and reports link failures in place. A discussion offers the next page only after all its local parts arrive.

The emulator checks repeat visits, Back through duplicate page numbers, restored search history, Reader offset after detach and navigation, and same-page comment reveal.

All 31 source tests, lint and five API 37 tests passed. On Samsung, Back from the second footer restored the first footer. Next reopened page two at the top. A scrolled post remained scrolled after Home and reopen. Exact pixels were not measured.
