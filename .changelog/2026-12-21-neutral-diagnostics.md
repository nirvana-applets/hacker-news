# Compile without the embedded host

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Fable found the app referenced host classes through its debug controls. The app now compiles against local diagnostics and includes provider-embedded at runtime only. Refreshed the Kotlin kit from Moksha 555d16d7.

The hn verifier passed with 31 source tests, packaged provider validation, lint, service digest and nine API 37 fixtures. This verifies Standalone. Lite remains separate work.
