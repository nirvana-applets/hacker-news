# Recover account subscriptions independently

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

A failed account feed now closes its collector, removes account actions and offers a new subscription through Retry account or Refresh. Only failures during refresh get a refresh prefix. Browser and link notices can be dismissed without navigating or reloading the feed. The controlled browser forwards URL decisions, load errors and renderer exits.

The API 37 build used the client from 9472e71b. The AAR hashes matched and the Dev APK contained the new rejection handling. All 31 source tests, Android lint and five emulator cases passed. This verifies the controlled navigation sequence. It does not establish the cause of earlier timeouts or inject a terminal account feed failure.

The isolated voteAndSwitchAccount rerun also passed.
