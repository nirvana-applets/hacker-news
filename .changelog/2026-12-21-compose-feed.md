# First native feed

- Ported the adapter to the public page module. The native names replace dots with underscores. The key, part number, account checks and command guards stay with the website.
- Added the independent Kotlin activity, feed chooser, compact lazy rows, paging and recovery. The website handles detail links while the other screens are being ported.
- The first emulator switch lost the parent coroutine when its last subscription was cancelled. Keep the foreground scope alive until stop. Reserve the debug corner so the options button stays accessible.
- Clean dependency installation, type checking, 27 existing tests, applet check, Dev APK build and lint passed. Lint flagged backup rules and the full-bleed launcher. On the assigned emulator the standalone Dev app loaded live Top and New and refreshed New through Feed options. Signed-in actions, remaining routes and visual comparisons are pending.
