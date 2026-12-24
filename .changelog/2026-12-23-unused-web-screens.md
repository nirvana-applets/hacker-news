# Move the unused web screens to the legacy folder

Problem ID: repository-layout
Problem: Keep the workspace organized and free of retired framework guidance
Spirit animal: 🦝 Raccoon

The app's screens are native, so the earlier web screens in `src/ui` and `src/view` were no longer used. They now live in `legacy/web`, 48 files in all. Files still in use, such as the adapter and themes, stayed in `src`. No app behavior changed.

The source checks and the Standalone and Lite Developer builds passed. Both apps loaded live stories on a phone and the Lite app did on an emulator.
