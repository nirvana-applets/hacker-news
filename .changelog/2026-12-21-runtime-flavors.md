# Build Standalone and Lite from the same applet

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

The build selects a runtime provider without branching inside Compose or the page adapter. Standalone retains the app ID. Lite has its own ID, launcher text, runtime trust asset and user consent. Development checks default to Standalone. Integration accepts both and release checks require both. The disposable Lite fixture checks the identity on the consent screen and uses the same product tests.

On API 37, 31 source checks and all nine fixture journeys passed for each distribution with the local 0.8.0 SDK. Both APKs packaged the checked bookmarks module. Only the fixtures changed account and voted. Verified the refreshed Factory export separately. Release signing, device testing of these APKs, performance and remaining parity checks are open.
