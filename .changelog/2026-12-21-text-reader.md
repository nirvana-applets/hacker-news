# Read text posts and move between comment threads

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Read opens a text post in a separate reading view. Back restores the discussion. The comment shortcut skips nested replies and wraps at the end.

The emulator opened a public text post, showed Reader actions, returned to the discussion and advanced to the next root. All 31 source tests and five emulator cases passed. On the Samsung, the new search page started at the top. Back returned near the prior footer, which appeared after a short scroll. Exact pixel restoration remains unverified.
