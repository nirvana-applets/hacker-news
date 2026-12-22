# Hacker News for Android

Standalone runs independently. Experimental Lite uses the renderer in the Moksha app after you approve access. Both builds are named Hacker News and use the same Kotlin screens. Developer builds are named Hacker News (Dev). The Lite icon has a small Moksha badge in its bottom right corner, which you can hide in Moksha. Home and Me use the primary Hacker News context. Search opens a separate context for Algolia when needed. Saved uses a local SQLite database through the bundled bookmarks module. Each installation owns its session and saved data.

## Where to start

Read [the current specification](.specs/current.md) for a screen-by-screen source map. A story title comes from a website reader. Opening a discussion changes the current visit. Saving a story writes to the local library. A vote goes through the website and needs confirmation there. You can inspect these paths independently.

## Local build

Use Node 24.15.0, npm 11.14.1, Go 1.26.2, JDK 17 and the Android and Rust toolchains specified by Moksha. Set ANDROID_HOME. Check out Moksha at the revision in the source workflow, this project in its applets/nirvana-applets/hacker-news directory and the companion repository in applets/servelets at the revision in [the service builder](tools/service.mjs). The companion checkout must be clean. From the Moksha root run

```sh
export MOKSHA_HOME="$PWD"
npm ci
npm run build:local
cd applets/nirvana-applets/hacker-news
npm ci
npm run verify:source
npm run build
```

The build checks and packages the service, generates the local Kotlin SDK and bindings, and builds the developer APK in android/build/outputs/apk/standalone/developer. Use `npm run build -- --runtime shared` for android/build/outputs/apk/lite/developer. Each variant has its own sign-in, drafts, bookmarks and settings. Do not assemble directly against stale generated files. MOKSHA_SERVELETS_DIR can point to another parent directory containing bookmarks.

## Verify an emulator

Set ANDROID_SERIAL to an assigned emulator with empty fixture slots. Run

```sh
npm run verify:android -- --suite hn --device "$ANDROID_SERIAL" --application computer.nirvana.moksha.dev
```

Ordinary feature checks run Standalone. Append `--runtime shared` for Lite or `--runtime all` for integration. Lite tests require an empty Moksha (Dev) slot. The verifier installs Moksha (Dev) for the fixture and removes it afterwards. For release verification append `--release` with MOKSHA_RUNTIME_RELEASE_SHA256 set to the digest of the public Moksha certificate. This runs both fixtures and builds unsigned release APKs. Signing and publication are separate.

The fixture uses a separate application ID. Its WebView serves synthetic account and form pages for write tests. No login or real site mutation is required. The source workflow checks the adapter, manifest, kit and tests without access to the private companion checkout. The APK and emulator gate runs locally before release.

The [acceptance ledger](.specs/acceptance.archive.md#native-migration-acceptance) tracks remaining comparisons. Historical bundles in published/ are immutable reference material. The old tag and publication automation has been retired. No workflow here signs or publishes a release.
