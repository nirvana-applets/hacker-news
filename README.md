# Hacker News applet

The `hn-bookmarks` applet: a native Hacker News app with Home, Search, Saved and Me tabs, a + button for posting, and a personal Saved library with folders and notes. The current state is in [.specs/current.md](.specs/current.md), and the history of choices is in [.specs/decisions.md](.specs/decisions.md). Follow [AGENTS.md](AGENTS.md) when changing it.

## Build

Run these commands from the applet directory with Node 24.15.0.

```sh
npm ci
npm run check
npm run build
npx hacklet applet dev install . --device <serial>
```

`dev install` sends the last build; run `build` first. `npm test` runs the page module and route tests.

## Operator setup

Saved stories live in the `library` service: the shared `bookmarks` servelet from [nirvana-applets/bookmark-servelet](https://github.com/nirvana-applets/bookmark-servelet), run on the phone under the namespace `hn`. This repository has no servelet code and must have no `servelets/` directory.

- `build` and `check` look for the servelet in `--servelets`, then `HACKLET_SERVELETS_DIR`, then the nearest ancestor directory named `servelets/`. In a workspace, clone the servelet repository as `applets/servelets`; elsewhere set `HACKLET_SERVELETS_DIR` to its checkout.
- The build compiles it to WebAssembly and needs Go 1.24 or later on PATH.
- CI checks out the servelet repository at the commit pinned in the workflows. It is private today, so CI needs it made public or a token with read access.

Its data stays in Hacklet's private storage on the phone and is deleted when the applet is removed or its data is cleared. There is no port, token or tunnel. The earlier Node backend is under [legacy/](legacy/README.md), kept for history only.

## Limits

Home, Post and Me share one Hacker News session, the context `primary`, and its history; Search opens popular stories from [HN Search](https://hn.algolia.com/) in that history. Type to filter by text, choose a content type, sort by popularity or date, and narrow the period. Tap a comment count to open its discussion. Long press a story for sharing, saving and other actions. The Reader displays HN text posts. Outside links, final reply submission, sign-in and unsupported pages use the website in the same context. The service keeps one phone's data; it is not shared between devices.
