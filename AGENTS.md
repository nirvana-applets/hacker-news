# Hacker News

Read [.specs/current.md](.specs/current.md) first. Follow [Factory](factory/AGENTS.md) for the Kotlin applet. Use one distribution for everyday work and verify both Standalone and Lite for releases. Keep product decisions in .specs and record each change in .changelog. Refresh the generated kit from the matching local Moksha build. Run applet commands from android and kit verification from this directory.

Use the public page SDK for the website adapter and the Kotlin SDK for the foreground. Keep the two origins separate. Exercise votes, moderation, submission and sign-out only on controlled fixtures. Preserve published artifacts byte for byte.

## Private Android releases on macOS

A Hacker News release prepares both Standalone and Lite with the same HN certificate. The platform uses a separate certificate for Moksha, which contains the renderer that Lite uses. Keep every APK private. No public registry, tag, GitHub Release or CI app publication is required. Only the developer chooses versions. Check the package version, Android versionName and versionCode, the bookmarks revision pinned in tools/service.mjs and the platform used for the build.

Use the matching platform checkout's AGENTS.md and .agents/skills/moksha-release/SKILL.md. Use the workspace root three levels above this checkout for the standard layout. Read docs/building.md there. Get the directory of trusted signed APKs from the developer. For initial setup it contains Moksha.apk and HN-Standalone.apk. A completed private archive also works.

1. Verify the source, service and both providers on controlled fixtures. From the platform root the agent may run `npm run release:private -- check applets/nirvana-applets/hacker-news "$REFERENCES" HN` with REFERENCES set to that directory. The build checks the service, generates both release variants and verifies Lite against the reference Moksha certificate. Never use fixture outputs for installation.
2. Report the actual revisions, IDs, versions and gaps. Resolve failures first. Always ask the developer to run the final commands personally in Terminal from the platform root. Substitute their real reference directory in the setup command. On first use provide `npm run release:private -- setup applets/nirvana-applets/hacker-news "$REFERENCES" HN`. For each release provide `npm run release:private`.
3. Stop before setup and signing. Never execute these commands, read release keys, signing settings or Keychain, enter confirmations, publish, or arrange for another tool to do so. Even developer approval in chat does not delegate the final action. Ask only for the finished archive directory.
4. Verify the archive checksums, manifests, both signed applet identities, the Moksha certificate pinned in Lite and embedded bookmarks digest. Obtain separate device approvals before any phone changes. Report unresolved performance or upgrade checks. A signed archive alone does not approve release or installation.
