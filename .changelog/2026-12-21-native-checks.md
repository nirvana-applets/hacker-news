# Verify the standalone applet

Replace the obsolete hosted manifest and tag workflow with a source gate pinned to the SDK checkout. Keep the private service build and Android fixture checks local. No signed or published files changed.

The local verifier passed for version 0.7.0 on the assigned emulator. It verified the kit, TypeScript, 28 tests, adapter, packaged module, APK metadata and the isolated interaction scenario. The fixture slots were empty afterwards. Remote CI awaits publication of the SDK commit.
