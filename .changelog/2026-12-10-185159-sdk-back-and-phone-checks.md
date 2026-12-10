# The SDK takes over Back from a restored screen; phone checks of the bug hunt fixes

- Goal: drop the applet's own Back rule for a restored discussion now that the SDK router has it, and check the bug hunt fixes on the phone.
- Changes: the Back handler in [src/main.tsx](../src/main.tsx) is gone. The SDK router now answers Android Back on a restored first entry off the start page by opening the start page, and Back there then leaves; a screen a link from outside opened still leaves at once. A watch Genesis refuses past `watchesMax` is now an error in the SDK, not a feed left loading. The version is unchanged.
- Decisions: a restored feed tab other than Top also goes to Top first, the rule X follows on its tab roots.
- Verification: `check`, `test` (23 pass) and `build` pass against the linked SDK.
