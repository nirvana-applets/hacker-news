# Replace the Factory kit with MStack

Problem ID: repository-layout
Problem: Keep the workspace organized and free of retired framework guidance
Spirit animal: 🦝 Raccoon

MStack is the current applet guidance. The generated `factory/` kit is gone. All 30 files matched the hashes in its kit.json, so no local edits were lost. `mstack/` is now a submodule at d85a6b8. The repository instructions, the Android instructions and the README point there.

`verify:source` no longer verifies a kit. It still runs the type check, tests and applet check. The bookmarks pin in tools/service.mjs moves to 420235b, which changes only the servelet README and a record. Push that commit before this one. The service passed its 90 checks. Earlier decisions still link to factory/ files, which stay in Git history. No app code changed.
