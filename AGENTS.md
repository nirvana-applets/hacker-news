# Hacker News

Start with [current behavior](.specs/current.md), [the project manifest](android/moksha.json), [Factory](factory/AGENTS.md) and its [applet entry](factory/applets/AGENTS.md). Confirm the Kotlin kit matches the selected Moksha SDK. The [source workflow](.github/workflows/android-check.yml) pins its own platform revision. For explicit workspace integration report any difference. Refresh generated guidance only from the matching kit.

## Work by responsibility

- Change screens and navigation in `android/src/main/java/applet`. Change website readers, guards and evidence in `src/page`. Keep the primary Hacker News and lazy Algolia contexts separate. The Android entry starts the page agent once.
- Check the service pin in `tools/service.mjs` for Saved. Treat the companion checkout as a separate owner. Keep project decisions in .specs and record each change in .changelog. Preserve published artifacts byte for byte.
- Run npm scripts at this repository root with MOKSHA_HOME set. They target android. Use [the build guide](README.md#local-build) for source checks and the assigned emulator. Use one provider for routine changes and both for distribution changes and releases. Exercise votes, moderation, submission and sign-out only on controlled fixtures.
- Use the matching platform's device and branch rules. Keep verification separate from publication. Report the revision, provider, evidence and gaps. Treat archived comparisons and past decisions as history.

## Private Android releases on macOS

A Hacker News release prepares both Standalone and Lite with the same HN certificate. The platform uses a separate certificate for Moksha, which contains the renderer that Lite uses. Keep every APK private. No public registry, tag, GitHub Release or CI app publication is required. Only the developer chooses versions. Check the package version, Android versionName and versionCode, the bookmarks revision pinned in tools/service.mjs and the platform used for the build.

Use the matching platform checkout's AGENTS.md and .agents/skills/moksha-release/SKILL.md. Use the workspace root three levels above this checkout for the standard layout. Read docs/building.md there. Get the directory of trusted signed APKs from the developer. For initial setup it contains Moksha.apk and HN-Standalone.apk. A completed private archive also works.

1. Verify the source, service and both providers on controlled fixtures. From the platform root the agent may run `npm run release:private -- check applets/nirvana-applets/hacker-news "$REFERENCES" HN` with REFERENCES set to that directory. The build checks the service, generates both release variants and verifies Lite against the reference Moksha certificate. Never use fixture outputs for installation.
2. Report the actual revisions, IDs, versions and gaps. Resolve failures first. Always ask the developer to run the final commands personally in Terminal from the platform root. Substitute their real reference directory in the setup command. On first use provide `npm run release:private -- setup applets/nirvana-applets/hacker-news "$REFERENCES" HN`. For each release provide `npm run release:private`.
3. Stop before setup and signing. Never execute these commands, read release keys, signing settings or Keychain, enter confirmations, publish, or arrange for another tool to do so. Even developer approval in chat does not delegate the final action. Ask only for the finished archive directory.
4. Verify the archive checksums, manifests, both signed applet identities, the Moksha certificate pinned in Lite and embedded bookmarks digest. Obtain separate device approvals before any phone changes. Report unresolved performance or upgrade checks. A signed archive alone does not approve release or installation.
