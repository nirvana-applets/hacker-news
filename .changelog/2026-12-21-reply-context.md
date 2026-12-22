# show parent context and detect edits after preparation

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Added parent context, formatting, form reveal and explicit clipboard fallback. Emulator checks cover selection boundaries and changed text after preparation. Manual handoff still needs visual verification.

Verified with TypeScript, 31 source tests, Android lint and 7 emulator cases. Public reads only outside fixtures.
