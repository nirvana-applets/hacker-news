# Saved review fixes

- Goal: fix the applet-side findings of the alpha 0.3.0 review of Saved (HN-4, HN-6, HN-7).
- Changes: `src/library.ts` counts local changes to the saved ids and tracks saves and removals in flight; a reload reads the ids again when one happened while it read, keeps the shown state of ids still being written, and does not raise the store's version when nothing changed. `src/screens/saved.tsx` rereads as many rows as it shows, page by page, instead of at most 100. Records whose snapshot the applet cannot read are listed as a placeholder with Remove instead of being dropped; a save or update answer that cannot be read falls back to the snapshot that was sent.
- Decisions: HN-3 (the saved-ids copy outlives Clear data) is left to the platform: only clearing the applet origin's web storage fixes it without starting the servelet on Home.
- Verification: `npm run typecheck`, `let-applet check .` and `let-applet build` pass with no warnings. Not run on a device.
