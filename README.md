# Hacker News for Android

Standalone runs independently. Experimental Lite uses the renderer in the Moksha app after you approve access. Both builds are named Hacker News and use the same Kotlin screens. Developer builds are named Hacker News (Dev). The Lite icon has a small Moksha badge in its bottom right corner, which you can hide in Moksha. Home and Me use the primary Hacker News context. Search opens a separate context for Algolia when needed. Saved uses a local SQLite database through the bundled bookmarks module. Each installation owns its session and saved data.

## Where to start

Read [the current specification](.specs/current.md) for a screen-by-screen source map. A story title comes from a website reader. Opening a discussion changes the current visit. Saving a story writes to the local library. A vote goes through the website and needs confirmation there. You can inspect these paths independently.

## Local build

Use Node 24.15.0, npm 11.14.1, Go 1.26.2, JDK 17 and the Android SDK. Set ANDROID_HOME. The Moksha SDK and CLI come from npm and the Android libraries from Maven Central, at the versions in package.json and [the Gradle build](android/build.gradle.kts). Keep those versions the same. Check out the companion repository at the revision in [the service builder](tools/service.mjs). It must be clean. Set MOKSHA_SERVELETS_DIR to the directory that contains bookmarks, or keep both projects in the Moksha workspace, where it is found at ../../servelets. From this directory run

```sh
npm ci
npm run verify:source
npm run build
```

The build checks and packages the service, generates the Kotlin bindings, and builds the developer APK in android/build/outputs/apk/standalone/developer. Lite developer builds trust one Moksha (Dev) app, so set MOKSHA_RUNTIME_APK to its APK. Then use `npm run build -- --runtime shared` for android/build/outputs/apk/lite/developer. Each variant has its own sign-in, drafts, bookmarks and settings. Do not assemble directly against stale generated files.

## Verify an emulator

Set ANDROID_SERIAL to an assigned emulator with empty fixture slots. Run

```sh
npm run verify:android -- --suite hn --device "$ANDROID_SERIAL" --application computer.nirvana.moksha.dev
```

Ordinary feature checks run Standalone. Append `--runtime shared` for Lite or `--runtime all` for integration. Lite tests require MOKSHA_RUNTIME_APK and an empty Moksha (Dev) slot. The verifier installs that APK for the fixture and removes it afterwards. For release verification append `--release` with MOKSHA_RUNTIME_RELEASE_SHA256 set to the digest of the public Moksha certificate. This runs both fixtures and builds unsigned release APKs. Signing and publication are separate.

The fixture uses a separate application ID. Its WebView serves synthetic account and form pages for write tests. No login or real site mutation is required. The source workflow checks the adapter, manifest, kit and tests without access to the private companion checkout. The APK and emulator gate runs locally before release.

The [acceptance ledger](.specs/acceptance.archive.md#native-migration-acceptance) tracks remaining comparisons. Historical bundles in published/ are immutable reference material. The old tag and publication automation has been retired. No workflow here signs or publishes a release.
