# Freeze the native migration reference

- Goal. Keep every existing interaction visible during the Kotlin migration.
- Changes. Added 77 comparison rows to the current specification.
- Decisions. Keep the existing applet and compare both native flavors to release 0.6.1.
- Verification. The locked install, applet check, test suite and build passed. Emulator comparison is pending. No website writes occurred.
