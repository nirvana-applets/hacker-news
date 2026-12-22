# share one name, badge Lite and fix Back

Problem ID: applet-ui-performance
Problem: Keep interactions responsive and let authors choose their UI toolkit
Spirit animal: 🦅 Eagle

Standalone and Lite are both named Hacker News. Lite adds a small Moksha badge at the bottom right of its icon. Its shared renderer now comes from the Moksha app, so there is no separate Runtime app to install. Back closes a revealed website page before it leaves the screen. Returning from the background no longer reattaches a failed session, which had left Back without effect on the recovery screen. The Factory kit matches the current platform build. CI builds against the platform commit that hosts the renderer.
