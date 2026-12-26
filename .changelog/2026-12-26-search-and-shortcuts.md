# Preserve early search responses and expose app shortcuts

Problem ID: platform-release-review
Problem: Review changes since 0.11.0 and bring five applets up to date
Spirit animal: 🦡 Badger

Search now keeps an attributed response that arrives before document readiness. Once the response fills both feeds, the adapter cancels its fallback timer and observer. The page warning no longer prints the parser exception.

The published 0.11.0 SDK still uses its floating launcher and lacks the newer network guards. Builds with the newer workspace SDK expose App shortcuts under Settings, Accessibility and reclaim the old launcher space. Both builds keep the same deep links, data and package versions.

All 31 source tests passed. A synthetic early response produced two updates before the change and one afterward. Both default Dev builds passed. On an Android 17 emulator, the published build upgraded in place to the workspace build. The menu opened and Back returned to the feed. Search briefly offered retry before the results arrived. Signed-in changes and live writes were not exercised.
